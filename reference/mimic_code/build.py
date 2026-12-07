"""Build mimic-code KDIGO and Sepsis-3 concepts for MIMIC-IV demo 2.2 in DuckDB.

Run from the project root:
    reference/mimic_code/.venv/bin/python reference/mimic_code/build.py

Steps:
  1. Load the needed MIMIC-IV CSVs into schemas mimiciv_hosp / mimiciv_icu.
  2. Run the mimic-code concepts (sql/*.sql, DuckDB dialect from mimic-code
     303d26c) into schema mimiciv_derived, in dependency order.
  3. Export kdigo_stages.csv and max_stage_by_hadm.csv (joined with the stream
     index: hadm_id -> patient); suspicion_of_infection.csv, sofa.csv,
     sepsis3.csv and sepsis_by_hadm.csv (document 14, R2).

Data: data/mimic-iv-demo of the project, or of the nearest ancestor that has
one (so it is found from a .claude/worktrees/ checkout too).
"""
import argparse
from pathlib import Path

import duckdb

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = next((d / "data/mimic-iv-demo" for d in [ROOT, *ROOT.parents]
             if (d / "data/mimic-iv-demo").is_dir()), ROOT / "data/mimic-iv-demo")
SRC = DATA / "mimic-iv-clinical-database-demo-2.2"
INDEX = DATA / "stream/index.csv"

TABLES = {
    "mimiciv_hosp": ["admissions", "patients", "labevents",
                     "microbiologyevents", "prescriptions"],
    "mimiciv_icu": ["icustays", "outputevents", "chartevents", "inputevents"],
}
# dependency order (mimic-code concepts_duckdb/duckdb.sql, restricted to what
# kdigo_stages and sepsis3 need)
CONCEPTS = ["urine_output", "weight_durations", "crrt",
            "kdigo_creatinine", "kdigo_uo", "kdigo_stages",
            "icustay_times", "icustay_hourly",
            "bg", "chemistry", "complete_blood_count", "enzyme", "gcs",
            "vitalsign", "urine_output_rate", "ventilator_setting",
            "oxygen_delivery", "ventilation",
            "antibiotic", "dobutamine", "dopamine", "epinephrine",
            "norepinephrine",
            "sofa", "suspicion_of_infection", "sepsis3"]


def load(con):
    for schema, tables in TABLES.items():
        con.execute(f"CREATE SCHEMA IF NOT EXISTS {schema}")
        sub = "hosp" if schema == "mimiciv_hosp" else "icu"
        for t in tables:
            path = SRC / sub / f"{t}.csv.gz"
            con.execute(
                f"CREATE OR REPLACE TABLE {schema}.{t} AS "
                f"SELECT * FROM read_csv('{path}', header=true, sample_size=-1)")
    # labevents.valuenum / chartevents.valuenum must be numeric, *time TIMESTAMP
    for schema, t, col, typ in [
        ("mimiciv_hosp", "labevents", "valuenum", "DOUBLE"),
        ("mimiciv_icu", "chartevents", "valuenum", "DOUBLE"),
        ("mimiciv_icu", "chartevents", "value", "VARCHAR"),
        ("mimiciv_icu", "outputevents", "value", "DOUBLE"),
        ("mimiciv_icu", "inputevents", "rate", "DOUBLE"),
        ("mimiciv_icu", "inputevents", "amount", "DOUBLE"),
    ]:
        con.execute(f"ALTER TABLE {schema}.{t} ALTER {col} TYPE {typ}")


def concepts(con):
    con.execute("CREATE SCHEMA IF NOT EXISTS mimiciv_derived")
    for c in CONCEPTS:
        con.execute((HERE / "sql" / f"{c}.sql").read_text())
        n = con.execute(f"SELECT count(*) FROM mimiciv_derived.{c}").fetchone()[0]
        print(f"{c}: {n} rows")


def export(con, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    con.execute(f"""COPY (SELECT * FROM mimiciv_derived.kdigo_stages
                 ORDER BY subject_id, hadm_id, stay_id, charttime)
                 TO '{out / "kdigo_stages.csv"}' (HEADER)""")
    con.execute(f"""
    COPY (
      WITH idx AS (SELECT * FROM read_csv('{INDEX}', header=true, all_varchar=true)),
      st AS (
        SELECT hadm_id,
               count(DISTINCT stay_id) AS icu_stays,
               max(aki_stage) AS max_stage,
               max(aki_stage_creat) AS max_stage_creat,
               max(aki_stage_uo) AS max_stage_uo,
               max(aki_stage_crrt) AS max_stage_crrt,
               min(charttime) FILTER (WHERE aki_stage >= 1) AS first_aki_at
        FROM mimiciv_derived.kdigo_stages GROUP BY hadm_id)
      SELECT idx.patient, CAST(idx.hadm_id AS BIGINT) AS hadm_id,
             CAST(idx.subject_id AS BIGINT) AS subject_id,
             CAST(idx.included AS INT) AS included, idx.reason,
             coalesce(st.icu_stays, 0) AS icu_stays,
             st.max_stage, st.max_stage_creat, st.max_stage_uo,
             st.max_stage_crrt, st.first_aki_at
      FROM idx LEFT JOIN st ON st.hadm_id = CAST(idx.hadm_id AS BIGINT)
      ORDER BY idx.patient
    ) TO '{out / "max_stage_by_hadm.csv"}' (HEADER)""")
    export_sepsis(con, out)


def export_sepsis(con, out: Path):
    for t, order in [("suspicion_of_infection", "subject_id, ab_id"),
                     ("sofa", "stay_id, hr"),
                     ("sepsis3", "subject_id, stay_id")]:
        con.execute(f"""COPY (SELECT * FROM mimiciv_derived.{t} ORDER BY {order})
                     TO '{out / (t + ".csv")}' (HEADER)""")
    # one row per hospital admission of the stream index. sepsis3 is per ICU
    # stay (first suspicion with SOFA >= 2 in [-48 h, +24 h]); suspicion is per
    # antibiotic (hadm_id may be empty when the antibiotic is outside an
    # admission). SOFA maxima are over the ICU stays of the admission.
    con.execute(f"""
    COPY (
      WITH idx AS (SELECT * FROM read_csv('{INDEX}', header=true, all_varchar=true)),
      st AS (SELECT hadm_id, stay_id, intime FROM mimiciv_icu.icustays),
      soi AS (
        SELECT hadm_id,
               count(*) FILTER (WHERE suspected_infection = 1) AS suspicions,
               min(suspected_infection_time)
                 FILTER (WHERE suspected_infection = 1) AS first_suspicion_at
        FROM mimiciv_derived.suspicion_of_infection
        WHERE hadm_id IS NOT NULL GROUP BY hadm_id),
      s3 AS (
        SELECT st.hadm_id, s.*,
               row_number() OVER (PARTITION BY st.hadm_id
                                  ORDER BY s.suspected_infection_time) AS rn
        FROM mimiciv_derived.sepsis3 s JOIN st USING (stay_id)),
      sf AS (
        SELECT st.hadm_id, count(DISTINCT st.stay_id) AS icu_stays,
               max(sofa_24hours) AS max_sofa,
               max(respiration_24hours) AS max_respiration,
               max(coagulation_24hours) AS max_coagulation,
               max(liver_24hours) AS max_liver,
               max(cardiovascular_24hours) AS max_cardiovascular,
               max(cns_24hours) AS max_cns,
               max(renal_24hours) AS max_renal
        FROM mimiciv_derived.sofa f JOIN st USING (stay_id) GROUP BY st.hadm_id)
      SELECT idx.patient, CAST(idx.hadm_id AS BIGINT) AS hadm_id,
             CAST(idx.subject_id AS BIGINT) AS subject_id,
             CAST(idx.included AS INT) AS included,
             coalesce(sf.icu_stays, 0) AS icu_stays,
             coalesce(soi.suspicions, 0) AS suspicions, soi.first_suspicion_at,
             CASE WHEN s3.stay_id IS NOT NULL THEN 1 ELSE 0 END AS sepsis3,
             s3.stay_id AS sepsis_stay_id, s3.suspected_infection_time,
             s3.antibiotic_time, s3.culture_time, s3.sofa_time, s3.sofa_score,
             s3.respiration, s3.coagulation, s3.liver, s3.cardiovascular,
             s3.cns, s3.renal,
             sf.max_sofa, sf.max_respiration, sf.max_coagulation, sf.max_liver,
             sf.max_cardiovascular, sf.max_cns, sf.max_renal
      FROM idx
      LEFT JOIN soi ON soi.hadm_id = CAST(idx.hadm_id AS BIGINT)
      LEFT JOIN s3 ON s3.hadm_id = CAST(idx.hadm_id AS BIGINT) AND s3.rn = 1
      LEFT JOIN sf ON sf.hadm_id = CAST(idx.hadm_id AS BIGINT)
      ORDER BY idx.patient
    ) TO '{out / "sepsis_by_hadm.csv"}' (HEADER)""")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(HERE / "mimic_demo.duckdb"))
    ap.add_argument("--out", default=str(HERE / "out"))
    a = ap.parse_args()
    Path(a.db).unlink(missing_ok=True)
    con = duckdb.connect(a.db)
    load(con)
    concepts(con)
    export(con, Path(a.out))
    print(f"exported to {a.out}")


if __name__ == "__main__":
    main()
