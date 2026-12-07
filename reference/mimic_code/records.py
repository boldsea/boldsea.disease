"""Records of adapter v3 against the inputs of mimic-code sofa / suspicion_of_infection.

Run from the project root after build.py:
    reference/mimic_code/.venv/bin/python reference/mimic_code/records.py [--stream ...]

For every group of records that the sepsis model will read, the stream v3
(adapter/mimic_demo.py --scope all) is matched against the mimic-code derived
table that sofa / suspicion_of_infection read, on the included admissions of
the stream index. Each group prints matched / only-stream / only-mimic and the
classes of the differences. Output: out/records.json (counts) and
out/records_diff.csv (one row per unmatched key, for inspection).

Matching is on the record level (time, and value where both have one), not
on the SOFA score: whether the scores agree is a question for R3/R4.
"""
import argparse
import json
from pathlib import Path

import duckdb

from build import DATA, HERE

TOL = 1e-6


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(HERE / "mimic_demo.duckdb"))
    ap.add_argument("--stream", default=str(DATA / "stream-v3/stream.jsonl"))
    ap.add_argument("--index", default=str(DATA / "stream-v3/index.csv"))
    ap.add_argument("--out", default=str(HERE / "out"))
    a = ap.parse_args()
    con = duckdb.connect(a.db, read_only=True)
    con.execute("SET TimeZone = 'UTC'")
    con.execute(f"""
      CREATE TEMP TABLE idx AS
      SELECT patient, CAST(hadm_id AS BIGINT) AS hadm_id, CAST(subject_id AS BIGINT) AS subject_id
      FROM read_csv('{a.index}', header=true, all_varchar=true) WHERE included = '1'""")
    # stream: one row per record id, updates folded in (first non-null of each field)
    con.execute(f"""
      CREATE TEMP TABLE raw AS
      SELECT * FROM read_json('{a.stream}', format='newline_delimited', union_by_name=true,
                              sample_size=-1, maximum_object_size=1048576)""")
    cols = {r[0] for r in con.execute("DESCRIBE raw").fetchall()}
    def f(c, typ="VARCHAR"):
        return f"first(CAST({c} AS {typ})) FILTER (WHERE {c} IS NOT NULL) AS {c}" if c in cols else f"CAST(NULL AS {typ}) AS {c}"
    ts = "TIMESTAMP"
    con.execute(f"""
      CREATE TEMP TABLE rec AS
      SELECT r.patient, r.model, r.id, idx.hadm_id, idx.subject_id,
             {f('observedAt', ts)}, {f('startedAt', ts)}, {f('endedAt', ts)}, {f('availableAt', ts)},
             {f('resultAt', ts)}, {f('value', 'DOUBLE')}, {f('drug')}, {f('route')}, {f('flag')},
             {f('specimen')}, {f('result')}, {f('unit')}, {f('sourceRef')}, {f('setting')}
      FROM raw r JOIN idx USING (patient)
      WHERE r.model IS NOT NULL AND r.model <> 'Model Patient'
      GROUP BY r.patient, r.model, r.id, idx.hadm_id, idx.subject_id""")

    report, diffs = {}, []

    def group(name, stream_sql, mimic_sql, key, value=None, classify=None):
        """stream_sql / mimic_sql: SELECT with columns `key` (+ v when value)."""
        k = ", ".join(key)
        con.execute(f"CREATE OR REPLACE TEMP TABLE s AS SELECT DISTINCT * FROM ({stream_sql})")
        con.execute(f"CREATE OR REPLACE TEMP TABLE m AS SELECT DISTINCT * FROM ({mimic_sql})")
        both = con.execute(f"SELECT count(*) FROM (SELECT {k} FROM s INTERSECT SELECT {k} FROM m)").fetchone()[0]
        only_s = con.execute(f"SELECT * FROM s WHERE ({k}) NOT IN (SELECT ({k}) FROM m)").fetchdf()
        only_m = con.execute(f"SELECT * FROM m WHERE ({k}) NOT IN (SELECT ({k}) FROM s)").fetchdf()
        res = {"both": int(both), "only_stream": len(only_s), "only_mimic": len(only_m)}
        if value:
            vd = con.execute(f"""SELECT count(*) FROM s JOIN m USING ({k})
                                 WHERE abs(s.v - m.v) > {value} OR (s.v IS NULL) <> (m.v IS NULL)""").fetchone()[0]
            res["value_differs"] = int(vd)
        if classify:
            res["classes"] = classify(only_s, only_m)
        report[name] = res
        for side, df in (("stream", only_s), ("mimic", only_m)):
            for row in df.head(200).itertuples(index=False):
                diffs.append({"group": name, "side": side, "row": json.dumps(row._asdict(), default=str)})
        line = f"{name}: both {both}, only stream {len(only_s)}, only mimic {len(only_m)}"
        if value:
            line += f", value differs {res['value_differs']}"
        print(line)
        for c, n in (res.get("classes") or {}).items():
            print(f"    {c}: {n}")

    def count_by(df, col):
        return {str(k): int(v) for k, v in df[col].value_counts().items()} if len(df) else {}

    # ---------- labs: mimic sofa joins them on hadm_id ----------
    def lab_classes(only_s, only_m):
        out = {}
        if len(only_s):
            out["stream: lab without hadm_id (ED / outside the admission in labevents)"] = int(only_s.no_hadm.sum())
            out["stream: other"] = int((~only_s.no_hadm).sum())
        if len(only_m):
            out["mimic: outside [admittedAt, dischargedAt] of the stream"] = int(only_m.outside.sum())
            out["mimic: other"] = int((~only_m.outside).sum())
        return out

    for name, model, table, col, item in [
        ("platelets", "Model Platelets", "complete_blood_count", "platelet", 51265),
        ("bilirubin", "Model Bilirubin", "enzyme", "bilirubin_total", 50885),
        ("creatinine (in the admission)", "Model Creatinine", "chemistry", "creatinine", 50912),
    ]:
        extra = "AND r.observedAt >= p.admittedAt" if model == "Model Creatinine" else ""
        group(name,
              f"""SELECT r.hadm_id, r.observedAt AS t, r.value AS v,
                         le.hadm_id IS NULL AS no_hadm
                  FROM rec r JOIN (SELECT patient, CAST(admittedAt AS TIMESTAMP) admittedAt FROM raw
                                   WHERE model = 'Model Patient') p USING (patient)
                  LEFT JOIN mimiciv_hosp.labevents le
                    ON 'mimic:labevents:' || le.labevent_id = r.sourceRef
                  WHERE r.model = '{model}' {extra}""",
              f"""SELECT x.hadm_id, x.charttime AS t, x.{col} AS v,
                         x.charttime < p.admittedAt OR x.charttime > p.dischargedAt AS outside
                  FROM mimiciv_derived.{table} x JOIN idx USING (hadm_id)
                  JOIN (SELECT patient, CAST(admittedAt AS TIMESTAMP) admittedAt,
                               CAST(dischargedAt AS TIMESTAMP) dischargedAt
                        FROM raw WHERE model = 'Model Patient') p USING (patient)
                  WHERE x.{col} IS NOT NULL""",
              ["hadm_id", "t"], value=1e-6, classify=lab_classes)

    # ---------- blood gas: mimic bg by subject, specimen ART. ----------
    group("PaO2 (arterial)",
          """SELECT r.subject_id, r.observedAt AS t, r.value AS v, le.hadm_id IS NULL AS no_hadm, false AS outside
             FROM rec r LEFT JOIN mimiciv_hosp.labevents le ON 'mimic:labevents:' || le.labevent_id = r.sourceRef
             WHERE r.model = 'Model PaO2'""",
          """SELECT b.subject_id, b.charttime AS t, b.po2 AS v, false AS no_hadm,
                    b.charttime < p.admittedAt OR b.charttime > p.dischargedAt AS outside
             FROM mimiciv_derived.bg b JOIN idx USING (hadm_id)
             JOIN (SELECT patient, CAST(admittedAt AS TIMESTAMP) admittedAt, CAST(dischargedAt AS TIMESTAMP) dischargedAt
                   FROM raw WHERE model = 'Model Patient') p USING (patient)
             WHERE b.specimen = 'ART.' AND b.po2 IS NOT NULL""",
          ["subject_id", "t"], value=1e-6, classify=lab_classes)
    group("FiO2 (lab 50816, fraction)",
          """SELECT r.subject_id, r.observedAt AS t, r.value AS v FROM rec r
             WHERE r.model = 'Model FiO2' AND r.sourceRef LIKE 'mimic:labevents:%'""",
          """SELECT b.subject_id, b.charttime AS t, b.fio2 / 100.0 AS v FROM mimiciv_derived.bg b
             JOIN idx USING (hadm_id) WHERE b.fio2 IS NOT NULL""",
          ["subject_id", "t"], value=1e-9,
          classify=lambda s, m: {"stream: value outside mimic range (0.2, 1]": int(((s.v <= 0.2) | (s.v > 1)).sum())} if len(s) else {})
    group("FiO2 (chart 223835, fraction)",
          """SELECT r.hadm_id, r.observedAt AS t, r.value AS v FROM rec r
             WHERE r.model = 'Model FiO2' AND r.sourceRef LIKE 'mimic:chartevents:%'""",
          """SELECT ce.hadm_id, ce.charttime AS t,
                    max(CASE WHEN valuenum > 0.2 AND valuenum <= 1 THEN valuenum
                             WHEN valuenum >= 20 AND valuenum <= 100 THEN valuenum / 100 END) AS v
             FROM mimiciv_icu.chartevents ce JOIN idx USING (hadm_id)
             WHERE itemid = 223835 AND valuenum > 0 AND valuenum <= 100
             GROUP BY ce.hadm_id, ce.charttime""",
          ["hadm_id", "t"], value=1e-9,
          classify=lambda s, m: {"mimic: value 1..20 (mimic NULL)": int(m.v.isna().sum())} if len(m) else {})

    # ---------- bedside ----------
    group("MAP (chart time)",
          "SELECT r.hadm_id, r.observedAt AS t FROM rec r WHERE r.model = 'Model MAP'",
          """SELECT ie.hadm_id, v.charttime AS t FROM mimiciv_derived.vitalsign v
             JOIN mimiciv_icu.icustays ie USING (stay_id) JOIN idx ON idx.hadm_id = ie.hadm_id
             WHERE v.mbp IS NOT NULL""",
          ["hadm_id", "t"])
    con.execute("""CREATE OR REPLACE TEMP TABLE smap AS
                   SELECT hadm_id, observedAt AS t, avg(value) AS v FROM rec
                   WHERE model = 'Model MAP' AND value > 0 AND value < 300 GROUP BY hadm_id, observedAt""")
    group("MAP (value, mimic range 0..300, mean over items)",
          "SELECT hadm_id, t, v FROM smap",
          """SELECT ie.hadm_id, v.charttime AS t, v.mbp AS v FROM mimiciv_derived.vitalsign v
             JOIN mimiciv_icu.icustays ie USING (stay_id) JOIN idx ON idx.hadm_id = ie.hadm_id
             WHERE v.mbp IS NOT NULL""",
          ["hadm_id", "t"], value=1e-6)
    group("GCS (chart time of any component)",
          "SELECT hadm_id, observedAt AS t FROM rec WHERE model LIKE 'Model GCS%'",
          """SELECT ie.hadm_id, g.charttime AS t FROM mimiciv_derived.gcs g
             JOIN mimiciv_icu.icustays ie USING (stay_id) JOIN idx ON idx.hadm_id = ie.hadm_id""",
          ["hadm_id", "t"])
    ett = con.execute("""SELECT count(*) FILTER (WHERE flag = 'unable'),
                                count(*) FILTER (WHERE flag = 'unable' AND value IS NOT NULL)
                         FROM rec WHERE model LIKE 'Model GCS%'""").fetchone()
    mett = con.execute("""SELECT count(*) FROM mimiciv_derived.gcs g JOIN mimiciv_icu.icustays ie USING (stay_id)
                          JOIN idx ON idx.hadm_id = ie.hadm_id WHERE g.gcs_unable = 1""").fetchone()[0]
    report["GCS verbal unable (ETT)"] = {"stream_flag_unable": ett[0], "stream_unable_with_value": ett[1],
                                         "mimic_gcs_unable_rows": int(mett)}
    print(f"GCS verbal 'No Response-ETT': stream flag=unable {ett[0]} (with value {ett[1]}), mimic gcs_unable rows {mett}"
          " (mimic scores these as GCS 15)")

    # ---------- vasopressors in SOFA: four drugs, start time and rate ----------
    for drug, table in [("norepinephrine", "norepinephrine"), ("epinephrine", "epinephrine"),
                        ("dopamine", "dopamine"), ("dobutamine", "dobutamine")]:
        group(f"vasopressor {drug}",
              f"""SELECT hadm_id, startedAt AS t, endedAt AS e, value AS v, unit FROM rec
                  WHERE model = 'Model Vasopressor' AND drug = '{drug}'""",
              f"""SELECT ie.hadm_id, x.starttime AS t, x.endtime AS e, x.vaso_rate AS v FROM mimiciv_derived.{table} x
                  JOIN mimiciv_icu.icustays ie USING (stay_id) JOIN idx ON idx.hadm_id = ie.hadm_id
                  WHERE x.vaso_rate IS NOT NULL""",
              ["hadm_id", "t", "e"], value=1e-9)
    units = con.execute("""SELECT drug, unit, count(*) FROM rec WHERE model = 'Model Vasopressor'
                           GROUP BY ALL ORDER BY ALL""").fetchall()
    report["vasopressor units"] = [list(u) for u in units]
    print("vasopressor units in stream:", ", ".join(f"{d} {u} {n}" for d, u, n in units))

    # ---------- ventilation: invasive hours per admission ----------
    vent = con.execute("""
      WITH sv AS (SELECT hadm_id, startedAt s, coalesce(endedAt, startedAt) e FROM rec
                  WHERE model = 'Model Ventilation' AND flag = 'invasive'),
           mv AS (SELECT ie.hadm_id, v.starttime s, v.endtime e FROM mimiciv_derived.ventilation v
                  JOIN mimiciv_icu.icustays ie USING (stay_id) JOIN idx ON idx.hadm_id = ie.hadm_id
                  WHERE v.ventilation_status = 'InvasiveVent'),
           hs AS (SELECT hadm_id, sum(date_diff('minute', s, e)) / 60.0 h FROM sv GROUP BY hadm_id),
           hm AS (SELECT hadm_id, sum(date_diff('minute', s, e)) / 60.0 h FROM mv GROUP BY hadm_id),
           ov AS (SELECT sv.hadm_id, sum(greatest(0, date_diff('minute', greatest(sv.s, mv.s), least(sv.e, mv.e)))) / 60.0 h
                  FROM sv JOIN mv USING (hadm_id) GROUP BY sv.hadm_id)
      SELECT count(*) FILTER (WHERE hs.h IS NOT NULL AND hm.h IS NOT NULL),
             count(*) FILTER (WHERE hs.h IS NOT NULL AND hm.h IS NULL),
             count(*) FILTER (WHERE hs.h IS NULL AND hm.h IS NOT NULL),
             round(sum(hs.h), 1), round(sum(hm.h), 1), round(sum(ov.h), 1)
      FROM hs FULL JOIN hm USING (hadm_id) LEFT JOIN ov USING (hadm_id)""").fetchone()
    flags = con.execute("SELECT flag, count(*) FROM rec WHERE model = 'Model Ventilation' GROUP BY ALL").fetchall()
    report["invasive ventilation"] = {"admissions_both": vent[0], "only_stream": vent[1], "only_mimic": vent[2],
                                      "hours_stream": vent[3], "hours_mimic": vent[4], "hours_overlap": vent[5],
                                      "stream_flags": dict(flags)}
    print(f"invasive ventilation, admissions: both {vent[0]}, only stream {vent[1]}, only mimic {vent[2]}; "
          f"hours stream {vent[3]}, mimic {vent[4]}, overlap {vent[5]} (stream flags {dict(flags)})")
    # what it changes for SOFA respiration: arterial gases inside an invasive interval
    pv = con.execute("""
      WITH g AS (SELECT r.hadm_id, r.observedAt t FROM rec r WHERE r.model = 'Model PaO2')
      SELECT count(*),
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM rec v WHERE v.model = 'Model Ventilation' AND v.flag = 'invasive'
                              AND v.hadm_id = g.hadm_id AND g.t BETWEEN v.startedAt AND coalesce(v.endedAt, v.startedAt))),
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM mimiciv_derived.ventilation v JOIN mimiciv_icu.icustays ie USING (stay_id)
                              WHERE ie.hadm_id = g.hadm_id AND v.ventilation_status = 'InvasiveVent'
                              AND g.t BETWEEN v.starttime AND v.endtime))
      FROM g""").fetchone()
    report["PaO2 inside invasive ventilation"] = {"pao2": pv[0], "stream_vent": pv[1], "mimic_vent": pv[2]}
    print(f"PaO2 records {pv[0]}: inside invasive ventilation by stream {pv[1]}, by mimic {pv[2]}")

    # ---------- antibiotics ----------
    group("antibiotic (start, drug)",
          """SELECT hadm_id, startedAt AS t, trim(lower(drug)) AS drug FROM rec WHERE model = 'Model Antibiotic'""",
          """SELECT a.hadm_id, a.starttime AS t, trim(lower(replace(replace(a.antibiotic, '#', ''), chr(10), ''))) AS drug
             FROM mimiciv_derived.antibiotic a JOIN idx USING (hadm_id)""",
          ["hadm_id", "t", "drug"],
          classify=lambda s, m: {**{f"stream: {k}": v for k, v in list(count_by(s, "drug").items())[:8]},
                                 **{f"mimic: {k}": v for k, v in list(count_by(m, "drug").items())[:8]}})

    # ---------- cultures: specimen, draw time, positive ----------
    # mimic-code suspicion_of_infection pairs cultures by subject, not by admission; the adapter takes the
    # subject's cultures from 72 h before admission to discharge, except those of another admission inside this one
    group("culture (specimen id, draw time)",
          """SELECT patient, CAST(replace(sourceRef, 'mimic:microbiologyevents:', '') AS BIGINT) AS msid,
                    observedAt AS t FROM rec WHERE model = 'Model Culture'""",
          """WITH me AS (SELECT micro_specimen_id msid, max(subject_id) subject_id, max(hadm_id) hadm_id,
                                coalesce(max(charttime), CAST(max(chartdate) AS TIMESTAMP)) t
                         FROM mimiciv_hosp.microbiologyevents GROUP BY micro_specimen_id),
                  p AS (SELECT patient, CAST(admittedAt AS TIMESTAMP) a, CAST(dischargedAt AS TIMESTAMP) d
                        FROM raw WHERE model = 'Model Patient')
             SELECT idx.patient, me.msid, me.t FROM me JOIN idx USING (subject_id) JOIN p USING (patient)
             WHERE me.t >= p.a - INTERVAL 72 HOUR AND me.t <= p.d
               AND NOT (me.hadm_id IS NOT NULL AND me.hadm_id <> idx.hadm_id AND me.t >= p.a)""",
          ["patient", "msid", "t"])
    pos = con.execute("""
      WITH me AS (SELECT micro_specimen_id msid,
                         max(CASE WHEN org_name IS NOT NULL AND org_itemid NOT IN (90856, 90760)
                                   AND org_name <> '' AND org_name <> 'CANCELLED' THEN 1 ELSE 0 END) pos
                  FROM mimiciv_hosp.microbiologyevents GROUP BY micro_specimen_id),
           s AS (SELECT CAST(replace(sourceRef, 'mimic:microbiologyevents:', '') AS BIGINT) msid, result FROM rec
                 WHERE model = 'Model Culture')
      SELECT coalesce(s.result, 'no result'), me.pos, count(*) FROM s JOIN me USING (msid) GROUP BY ALL ORDER BY ALL""").fetchall()
    report["culture positive: stream result x mimic positiveculture"] = [list(p) for p in pos]
    print("culture: stream result x mimic positiveculture:", ", ".join(f"{r}/{p}: {n}" for r, p, n in pos))
    orgs = con.execute("""SELECT org_itemid, org_name, count(DISTINCT micro_specimen_id) FROM mimiciv_hosp.microbiologyevents
                          WHERE org_itemid IN (90856, 90760) OR org_name = 'CANCELLED' GROUP BY ALL""").fetchall()
    report["mimic non-positive organisms"] = [list(o) for o in orgs]
    print("organisms mimic does not count as positive:", orgs)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    # side files for the baseline's mimic-aligned run (reference/sepsis --align): what mimic sofa does not see
    # or sees differently in the data, so that the residual difference is the implementation of the rules.
    # sofa joins complete_blood_count / enzyme / chemistry on hadm_id (labs without one are not seen), but bg on
    # subject_id (blood gases of the emergency department are seen)
    con.execute(f"""COPY (SELECT DISTINCT r.sourceRef FROM rec r JOIN mimiciv_hosp.labevents le
                         ON 'mimic:labevents:' || le.labevent_id = r.sourceRef WHERE le.hadm_id IS NULL
                         AND r.model IN ('Model Platelets', 'Model Bilirubin', 'Model Creatinine') ORDER BY 1)
                    TO '{out / "align_lab_no_hadm.csv"}' (HEADER)""")
    con.execute(f"""COPY (SELECT stay_id, starttime, endtime FROM mimiciv_derived.ventilation
                         WHERE ventilation_status = 'InvasiveVent' ORDER BY ALL)
                    TO '{out / "align_ventilation.csv"}' (HEADER)""")
    con.execute(f"""COPY (SELECT stay_id, intime_hr, outtime_hr FROM mimiciv_derived.icustay_times ORDER BY ALL)
                    TO '{out / "align_icustay_times.csv"}' (HEADER)""")
    (out / "records.json").write_text(json.dumps(report, indent=1, ensure_ascii=False, default=str))
    import csv
    with open(out / "records_diff.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["group", "side", "row"])
        w.writeheader()
        w.writerows(diffs)
    print(f"written {out / 'records.json'}, {out / 'records_diff.csv'}")


if __name__ == "__main__":
    main()
