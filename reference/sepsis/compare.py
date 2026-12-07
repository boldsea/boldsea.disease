"""Baseline Sepsis-3 implementation (reference/sepsis/out) against mimic-code (reference/mimic_code/out).

    reference/.venv/bin/python -m reference.sepsis.compare [--base reference/sepsis/out] [--mimic reference/mimic_code/out]

Suspicion — per antibiotic (key: patient, start time, drug); Sepsis-3 — per stay; SOFA — per hour
(key: stay, hour end; hour grids are shifted if the first heart rate is later than `intime`). Difference classes — README.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
COMP = ["respiration", "coagulation", "liver", "cardiovascular", "cns", "renal"]


def ts(s):
    return pd.to_datetime(s, utc=True, format="mixed").dt.tz_localize(None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=str(ROOT / "reference/sepsis/out"))
    ap.add_argument("--mimic", default=str(ROOT / "reference/mimic_code/out"))
    a = ap.parse_args()
    B, M = Path(a.base), Path(a.mimic)
    rep = {}

    # ---------- suspicion per antibiotic ----------
    bs = pd.read_csv(B / "suspicion.csv", dtype={"stay_id": str})
    ms = pd.read_csv(M / "suspicion_of_infection.csv", dtype={"stay_id": "Int64"})
    hadm = pd.read_csv(M / "sepsis_by_hadm.csv")[["patient", "hadm_id", "subject_id", "included"]]
    ms = ms.merge(hadm[hadm.included == 1], on="hadm_id")
    for d in (bs, ms):
        d["at"] = ts(d["antibiotic_time"])
        d["sit"] = ts(d["suspected_infection_time"])
        d["ct"] = ts(d["culture_time"])
    bs["drug_k"] = bs.drug.str.lower().str.strip()
    ms["drug_k"] = ms.antibiotic.str.lower().str.replace("#", "").str.strip()
    # repeats (same drug at the same time) are matched in order
    bs["k"] = bs.groupby(["patient", "at", "drug_k"]).cumcount()
    ms["k"] = ms.sort_values("ab_id").groupby(["patient", "at", "drug_k"]).cumcount()
    j = bs.merge(ms, on=["patient", "at", "drug_k", "k"], how="outer", suffixes=("_b", "_m"), indicator=True)
    both = j[j._merge == "both"]
    rep["suspicion"] = {
        "antibiotics_base": len(bs), "antibiotics_mimic": len(ms),
        "matched": int(len(both)), "only_base": int((j._merge == "left_only").sum()),
        "only_mimic": int((j._merge == "right_only").sum()),
        "suspected_agree": int((both.suspected == both.suspected_infection).sum()),
        "suspected_base_only": int(((both.suspected == 1) & (both.suspected_infection == 0)).sum()),
        "suspected_mimic_only": int(((both.suspected == 0) & (both.suspected_infection == 1)).sum()),
        "time_agree": int(((both.sit_b == both.sit_m) | (both.sit_b.isna() & both.sit_m.isna())).sum()),
        "culture_time_agree": int(((both.ct_b == both.ct_m) | (both.ct_b.isna() & both.ct_m.isna())).sum()),
    }
    dis = both[~((both.sit_b == both.sit_m) | (both.sit_b.isna() & both.sit_m.isna()))]
    rep["suspicion"]["time_differs_examples"] = dis[["patient", "at", "drug_k", "sit_b", "sit_m", "ct_b", "ct_m"]].head(10).astype(str).to_dict("records")

    # ---------- Sepsis-3 per stay ----------
    bst = pd.read_csv(B / "sepsis_by_stay.csv", dtype={"stay_id": str})
    m3 = pd.read_csv(M / "sepsis3.csv", dtype={"stay_id": str})
    # stays of the included admissions — those present in the baseline implementation
    icu = set(pd.read_csv(B / "sofa.csv", usecols=["stay_id"], dtype={"stay_id": str}).stay_id)
    b3 = bst[bst.sepsis3 == 1].copy()
    m3 = m3[m3.stay_id.isin(icu)].copy()
    for d in (b3, m3):
        d["sit"] = ts(d["suspected_infection_time"])
        d["sofa_t"] = ts(d["sofa_time"])
    j3 = b3.merge(m3, on="stay_id", how="outer", suffixes=("_b", "_m"), indicator=True)
    b2 = j3[j3._merge == "both"]
    disc = b2[(b2.sofa_t_b != b2.sofa_t_m) | (b2.sofa_score_b != b2.sofa_score_m)]
    rep["sepsis3_differs"] = disc[["patient_b" if "patient_b" in disc else "patient", "stay_id", "sit_b", "sofa_t_b", "sofa_t_m",
                                   "sofa_score_b", "sofa_score_m"] + [f"{k}_{x}" for k in COMP for x in "bm"]].astype(str).to_dict("records")
    rep["sepsis3"] = {
        "stays_base": int(len(b3)), "stays_mimic": int(len(m3)), "both": int(len(b2)),
        "only_base": j3[j3._merge == "left_only"].stay_id.tolist(),
        "only_mimic": j3[j3._merge == "right_only"].stay_id.tolist(),
        "suspicion_time_agree": int((b2.sit_b == b2.sit_m).sum()),
        "sofa_time_agree": int((b2.sofa_t_b == b2.sofa_t_m).sum()),
        "sofa_time_diff_h": b2.assign(d=(b2.sofa_t_b - b2.sofa_t_m).dt.total_seconds() / 3600).d.describe().round(2).to_dict(),
        "sofa_score_agree": int((b2.sofa_score_b == b2.sofa_score_m).sum()),
        **{f"{k}_agree": int((b2[f"{k}_b"] == b2[f"{k}_m"]).sum()) for k in COMP},
    }

    # ---------- hourly SOFA ----------
    bh = pd.read_csv(B / "sofa.csv", dtype={"stay_id": str})
    mh = pd.read_csv(M / "sofa.csv", dtype={"stay_id": str})
    bh["end"], mh["end"] = ts(bh.endtime), ts(mh.endtime)
    mh = mh[mh.stay_id.isin(icu)]
    jh = bh.merge(mh, on=["stay_id", "end"], suffixes=("_b", "_m"))
    rep["sofa_hourly"] = {
        "hours_base": len(bh), "hours_mimic": len(mh), "same_endtime": len(jh),
        "sofa_24h_agree": round(float((jh.sofa_24hours_b == jh.sofa_24hours_m).mean()), 4),
        **{f"{k}_24h_agree": round(float((jh[f"{k}_24hours_b"] == jh[f"{k}_24hours_m"]).mean()), 4) for k in COMP},
        **{f"{k}_hour_agree": round(float(((jh[f"{k}_b"] == jh[f"{k}_m"]) | (jh[f"{k}_b"].isna() & jh[f"{k}_m"].isna())).mean()), 4) for k in COMP},
    }
    (B / "compare.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False, default=str))
    print(json.dumps(rep, indent=1, ensure_ascii=False, default=str))


if __name__ == "__main__":
    main()
