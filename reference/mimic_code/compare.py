"""Compare mimic-code kdigo_stages (DuckDB) with the retrospective reference on the stream.

Run from the project root after build.py and the reference run:
    reference/.venv/bin/python -m reference --stream data/mimic-iv-demo/stream/stream.jsonl \
        --variant retrospective --policy min7d --out reference/mimic_code/out/ref-retro
    reference/mimic_code/.venv/bin/python reference/mimic_code/compare.py

Writes out/compare_by_hadm.csv (one row per hospitalization of the stream index with
component maxima on both sides and a discrepancy class) and prints crosstabs.
"""
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"


def kappa(a, b, k=4, weights=None):
    cm = np.zeros((k, k))
    for x, y in zip(a, b):
        cm[int(x), int(y)] += 1
    n = cm.sum()
    i, j = np.indices((k, k))
    w = (np.ones((k, k)) - np.eye(k)) if weights is None else ((i - j) ** 2) / (k - 1) ** 2
    exp = np.outer(cm.sum(1), cm.sum(0)) / n
    return 1 - (w * cm).sum() / (w * exp).sum()


def main():
    con = duckdb.connect(str(HERE / "mimic_demo.duckdb"), read_only=True)
    m = pd.read_csv(OUT / "max_stage_by_hadm.csv")
    ref = pd.read_csv(OUT / "ref-retro/patients.csv")
    obs = pd.read_csv(OUT / "ref-retro/observations.csv", parse_dates=["observedAt"])
    obs["observedAt"] = obs["observedAt"].dt.tz_localize(None)
    adm = ref[["patient", "admittedAt", "dischargedAt"]].copy()
    for c in ("admittedAt", "dischargedAt"):
        adm[c] = pd.to_datetime(adm[c]).dt.tz_localize(None)

    ks = con.sql("SELECT hadm_id, stay_id, charttime, aki_stage_creat, aki_stage_uo, aki_stage_crrt "
                 "FROM mimiciv_derived.kdigo_stages").df()
    icu = con.sql("SELECT hadm_id, stay_id, intime, outtime FROM mimiciv_icu.icustays").df()
    # rows of kdigo_uo whose uo stage is NULL only because uo_tm_6hr >= 12 (gap >= 6 h)
    uo_null = con.sql("""SELECT i.hadm_id, count(*) n FROM mimiciv_derived.kdigo_uo u
        JOIN mimiciv_icu.icustays i USING (stay_id)
        WHERE u.uo_tm_6hr >= 12 GROUP BY 1""").df().set_index("hadm_id")["n"]

    d = m.merge(ref[["patient", "maxStage"]], on="patient", how="left").merge(adm, on="patient", how="left")
    d = d.rename(columns={"maxStage": "ref_max", "max_stage": "mimic_max"})

    def mx(s):
        s = s.dropna()
        return int(s.max()) if len(s) else 0

    rows = []
    for _, x in d.iterrows():
        o = obs[(obs.patient == x.patient) & obs.stage.notna()]
        k = ks[ks.hadm_id == x.hadm_id]
        st = icu[icu.hadm_id == x.hadm_id]
        cr = o[o.model == "Model Creatinine"]
        in_win = np.zeros(len(cr), bool)
        for _, s in st.iterrows():
            in_win |= ((cr.observedAt >= s.intime - pd.Timedelta(days=7)) & (cr.observedAt <= s.outtime)).values
        r = {
            "patient": x.patient,
            "ref_cr": mx(cr.stage),
            "ref_cr_icuwin": mx(cr.stage[in_win]),
            "ref_uo": mx(o[o.model == "Model UrineOutput"].stage),
            "ref_rrt": mx(o[o.model == "Model RRT"].stage),
            "m_cr": mx(k.aki_stage_creat),
            "m_cr_in": mx(k.aki_stage_creat[k.charttime > x.admittedAt]) if pd.notna(x.admittedAt) else 0,
            "m_cr_pre": mx(k.aki_stage_creat[k.charttime <= x.admittedAt]) if pd.notna(x.admittedAt) else 0,
            "m_uo": mx(k.aki_stage_uo),
            "m_crrt": mx(k.aki_stage_crrt),
            "m_uo_null_gap": int(uo_null.get(x.hadm_id, 0)),
        }
        # does the reference's top UO stage sit in a 24 h window that spans a gap > 1 h
        # (ICU-stay boundary or an interval the adapter did not distribute)?
        u = obs[(obs.patient == x.patient) & (obs.model == "Model UrineOutput")].sort_values("observedAt")
        gap = u.observedAt.diff().dt.total_seconds().div(3600)
        top = u[u.stage == r["ref_uo"]] if r["ref_uo"] > 0 else u.iloc[0:0]
        r["ref_uo_gap_in_window"] = bool(any(
            (gap[(u.observedAt > t - pd.Timedelta(hours=24)) & (u.observedAt <= t)] > 1).any()
            for t in top.observedAt))
        rows.append(r)
    d = d.merge(pd.DataFrame(rows), on="patient")

    def klass(x):
        if x.included == 0:
            return "excluded_from_stream" + ("" if x.icu_stays == 0 else f"(mimic={x.mimic_max:.0f})")
        if x.icu_stays == 0:
            return "no_icu_stay" if x.ref_max > 0 else "agree(no_icu,0)"
        R, M = int(x.ref_max), int(x.mimic_max)
        if R == M:
            return "agree"
        out = []
        if R > M:
            if x.ref_cr == R and x.m_cr < R:
                out.append("ref_cr:ward_outside_icu" if x.ref_cr_icuwin < R else "ref_cr:comparator_before_intime-7d")
            if x.ref_uo == R and x.m_uo < R:
                out.append("ref_uo:gap_between_stays" if x.ref_uo_gap_in_window else "ref_uo:hourly_vs_raw")
            if x.ref_rrt == R and x.m_crrt < R:
                out.append("ref_rrt:not_crrt")
        else:
            if x.m_cr == M and x.ref_cr < M:
                out.append("mimic_cr:pre_admission" if x.m_cr_in < M else "mimic_cr:comparator_window")
            if x.m_uo == M and x.ref_uo < M:
                out.append("mimic_uo:hourly_vs_raw")
            if x.m_crrt == M and x.ref_rrt < M:
                out.append("mimic_crrt")
        return "+".join(out) or "other"

    d["class"] = d.apply(klass, axis=1)
    d.to_csv(OUT / "compare_by_hadm.csv", index=False)

    inc = d[d.included == 1].copy()
    inc["mimic"] = inc.mimic_max.map(lambda v: "noICU" if pd.isna(v) else str(int(v)))
    print(f"Max stage, all {len(inc)} stream hospitalizations (rows = reference retrospective, cols = mimic-code):")
    print(pd.crosstab(inc.ref_max.astype(int), inc.mimic, margins=True))
    icu_ = inc[inc.icu_stays > 0]
    a, b = icu_.ref_max.astype(int), icu_.mimic_max.astype(int)
    print(f"\nWith ICU stay: n={len(icu_)}, agreement={np.mean(a == b):.3f}, "
          f"kappa={kappa(a, b):.3f}, weighted kappa (quadratic)={kappa(a, b, weights='q'):.3f}")
    print(f"AKI yes/no (stage>=1) agreement={np.mean((a > 0) == (b > 0)):.3f}, kappa={kappa(a > 0, b > 0, k=2):.3f}")
    print("\nDiscrepancy classes:")
    print(d["class"].value_counts().to_string())
    cols = ["patient", "hadm_id", "ref_max", "mimic_max", "ref_cr", "ref_cr_icuwin", "ref_uo", "ref_rrt",
            "m_cr", "m_cr_pre", "m_uo", "m_crrt", "m_uo_null_gap", "class"]
    print("\nDiscordant ICU hospitalizations:")
    print(icu_[icu_.ref_max != icu_.mimic_max][cols].merge(d[["patient", "class"]]).to_string(index=False))
    print("\nNo ICU stay, reference stage >= 1:")
    print(inc[(inc.icu_stays == 0) & (inc.ref_max > 0)][["patient", "ref_max", "ref_cr", "ref_rrt"]]
          .to_string(index=False))


if __name__ == "__main__":
    main()
