"""Dataset assembly, canonical stream, ground truth, counterfactuals."""
from __future__ import annotations

import copy
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

from . import params as P
from .sim import Hosp, make_hosp, outpatient_values, U

ORDER = ["patient", "model", "id", "admittedAt", "dischargedAt", "age", "sex",
         "observedAt", "availableAt", "setting", "sourceRef", "drug", "startedAt", "endedAt", "value"]
MODEL_RANK = {"Model Patient": 0, "Model Weight": 1, "Model Creatinine": 2, "Model UrineOutput": 3,
              "Model Nephrotoxic": 4, "Model RRT": 5}


def rec(**kw):
    unknown = set(kw) - set(ORDER)
    assert not unknown, unknown
    return {k: kw[k] for k in ORDER if k in kw}


def build_cohort(seed: int):
    root = np.random.SeedSequence(seed)
    s_assign, s_patients, s_cf = root.spawn(3)
    rng = np.random.Generator(np.random.PCG64(s_assign))
    plan = []  # (cls, split)
    for cls, n in P.CLASS_COUNTS.items():
        order = rng.permutation(n)
        n_tr, n_tu = n * 2 // 5, n // 5
        for i in order:
            plan.append((cls, "train" if i < n_tr else "tune" if i < n_tr + n_tu else "test"))
    ids = rng.permutation(len(plan)) + 1
    child = s_patients.spawn(len(plan))
    hosps = []
    for (cls, split), num, ss in zip(plan, ids, child):
        H = make_hosp(cls, ss)
        H.pid, H.split = f"P{num:04d}", split
        hosps.append(H)
    hosps.sort(key=lambda h: h.pid)
    return hosps, s_cf


def stream_records(H: Hosp, pid: str | None = None):
    p = pid or H.pid
    out = [rec(patient=p, model="Model Patient", admittedAt=H.iso(0), dischargedAt=H.iso(H.discharge_h * 60),
               age=round(H.age, 1), sex=H.sex)]   # the imputed baseline (MDRD) is computed by the model (AKI v2.15)
    keys = [(-10 ** 12, 0, 0)]
    for s in H.scr:
        av = s["t"] + s["lag"]
        out.append(rec(patient=p, model="Model Creatinine", id=f"scr-{p}-{s['n']}", observedAt=H.iso(s["t"]),
                       availableAt=H.iso(av), setting=s["setting"], sourceRef=f"gen:{p}:scr:{s['n']}",
                       value=s["value"]))
        keys.append((av, 2, s["n"]))
    for w in H.wt:
        out.append(rec(patient=p, model="Model Weight", id=f"wt-{p}-{w['n']}", observedAt=H.iso(w["t"]),
                       availableAt=H.iso(w["t"]), sourceRef=f"gen:{p}:wt:{w['n']}", value=w["value"]))
        keys.append((w["t"], 1, w["n"]))
    for u in H.uo:
        out.append(rec(patient=p, model="Model UrineOutput", id=f"uo-{p}-{u['n']}", observedAt=H.iso(u["t"]),
                       availableAt=H.iso(u["t"]), sourceRef=f"gen:{p}:uo:{u['n']}", value=u["value"]))
        keys.append((u["t"], 3, u["n"]))
    for d in H.ntx:
        i = f"ntx-{p}-{d['n']}"
        out.append(rec(patient=p, model="Model Nephrotoxic", id=i, availableAt=H.iso(d["start"]),
                       sourceRef=f"gen:{p}:ntx:{d['n']}", drug=d["drug"], startedAt=H.iso(d["start"])))
        keys.append((d["start"], 4, d["n"]))
        out.append(rec(patient=p, model="Model Nephrotoxic", id=i, availableAt=H.iso(d["end"]),
                       sourceRef=f"gen:{p}:ntx:{d['n']}", endedAt=H.iso(d["end"])))
        keys.append((d["end"], 4, d["n"] + 0.5))
    for r in H.rrt_obs:
        i = f"rrt-{p}-{r['n']}"
        out.append(rec(patient=p, model="Model RRT", id=i, availableAt=H.iso(r["start_av"]),
                       sourceRef=f"gen:{p}:rrt:{r['n']}", startedAt=H.iso(r["start"])))
        keys.append((r["start_av"], 5, r["n"]))
        out.append(rec(patient=p, model="Model RRT", id=i, availableAt=H.iso(r["end_av"]),
                       sourceRef=f"gen:{p}:rrt:{r['n']}", endedAt=H.iso(r["end"])))
        keys.append((r["end_av"], 5, r["n"] + 0.5))
    order = sorted(range(len(out)), key=lambda i: keys[i])
    return [out[i] for i in order]


def dump_jsonl(path: Path, records):
    with open(path, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")


def ep_truth(H, e):
    return dict(kind=e.kind, onset=H.iso(e.onset * 60), nadirAt=H.iso(e.nadir * 60),
                plateauEnd=H.iso(e.plateau_end * 60), recoveredAt=H.iso(e.recovered * 60),
                mMin=round(e.m_min, 4), mRec=round(e.m_rec, 4))


def truth_record(H: Hosp):
    eps = [ep_truth(H, e) for e in H.episodes]
    if H.gfr_dip_s10:
        eps[0]["gfrDip"] = ep_truth(H, H.gfr_dip_s10)
    gfr = [e for e in H.episodes if e.kind == "gfr"]
    return dict(
        patient=H.pid, cls=H.cls, split=H.split, sex=H.sex, age=round(H.age, 1), black=H.black,
        weightKg=round(H.weight, 1), weightKnown=H.weight_known, sBase=round(H.s_base, 4), g0=round(H.g0, 4),
        ckd=H.ckd, cv=round(H.cv, 4), u0=round(H.u0, 4), kPerHour=round(H.k, 4),
        genWard=round(H.gen_ward, 4), genIcu=round(H.gen_icu, 4), volIcu=round(H.vol_icu, 4),
        icuMode=H.icu_mode or None,
        admittedAt=H.iso(0), dischargedAt=H.iso(H.discharge_h * 60),
        icu=[H.iso(H.icu[0] * 60), H.iso(H.icu[1] * 60)] if H.icu else None,
        injuryOnset=H.iso(min(e.onset for e in H.episodes) * 60) if H.episodes else None,
        gfrInjuryOnset=H.iso(min(e.onset for e in gfr) * 60) if gfr else None,
        episodes=eps,
        rrt=dict(clearance=round(H.rrt[2], 4),
                 sessions=[[H.iso(s * 60), H.iso(e * 60)] for s, e in H.rrt_sessions]) if H.rrt else None,
        trigger=dict(drug=H.trigger["drug"], startedAt=H.iso(H.trigger["start_h"] * 60)) if H.trigger else None,
        outpatientHistory=sum(1 for s in H.scr if s["setting"] == "outpatient"),
        forcedLateRecord=f"scr-{H.pid}-{H.late_n}" if H.late_n else None,
        nephrotoxic=[dict(drug=d["drug"], startedAt=H.iso(d["start"]), endedAt=H.iso(d["end"])) for d in H.ntx],
    )


def latent_frame(H: Hosp):
    first = min([0.0] + [e.onset for e in H.episodes]) - 24
    hours = np.arange(math.floor(first), math.floor(H.discharge_h) + 1) * 60.0
    hours = hours[(hours >= H.grid_min[0]) & (hours <= H.grid_min[-1])]
    return pd.DataFrame({
        "patient": H.pid,
        "time": [H.iso(m) for m in hours],
        "g": np.round(np.interp(hours, H.grid_min, H.g), 5),
        "h": np.round(np.interp(hours, H.grid_min, H.h), 5),
        "S": np.round(np.interp(hours, H.grid_min, H.S), 4),
        "c_rrt": np.round(np.interp(hours, H.grid_min, H.c), 4),
        "gen": np.round(np.interp(hours, H.grid_min, H.gen), 4),
        "vol": np.round(np.interp(hours, H.grid_min, H.vol), 4),
    })


# ---------- counterfactuals ----------

def make_counterfactuals(hosps, s_cf):
    rng = np.random.Generator(np.random.PCG64(s_cf))
    test = [h for h in hosps if h.split == "test"]
    pref = [h for h in test if h.cls in P.CF_PREFERRED]
    rest = [h for h in test if h.cls not in P.CF_PREFERRED]
    pick_i = rng.permutation(len(pref))[:P.CF_PATIENTS]
    chosen = [pref[i] for i in sorted(pick_i)]
    if len(chosen) < P.CF_PATIENTS:
        chosen += [rest[i] for i in rng.permutation(len(rest))[:P.CF_PATIENTS - len(chosen)]]
    chosen.sort(key=lambda h: h.pid)

    records, variants = [], []
    for H in chosen:
        has_hist = any(s["setting"] == "outpatient" for s in H.scr)
        kinds = ["drop_early", "shift_early"] + ([] if has_hist else ["add_history"])
        if H.cls == "S4":   # for S4 the history is the main contrast
            kinds = ["add_history"] + [k for k in kinds if k != "add_history"]
            nk = 1 + int(rng.random() < 0.5)
            sel = kinds[:1] + list(rng.choice(kinds[1:], size=nk - 1, replace=False))
        else:
            nk = 1 + int(rng.random() < 0.5)
            sel = list(rng.choice(kinds, size=nk, replace=False))
        for j, kind in enumerate(sel, 1):
            V = copy.copy(H)
            V.scr = [dict(s) for s in H.scr]
            vid = f"{H.pid}~cf{j}"
            inpt = [s for s in V.scr if s["setting"] == "inpatient"]
            early = min(inpt, key=lambda s: s["t"])
            changes = []
            if kind == "drop_early":
                V.scr.remove(early)
                changes.append(dict(op="remove", id=f"scr-{vid}-{early['n']}",
                                    originalId=f"scr-{H.pid}-{early['n']}", observedAt=H.iso(early["t"])))
            elif kind == "shift_early":
                dt = int(round(U(rng, (6, 24)) * 60))
                nt = min(early["t"] + dt, int(H.discharge_h * 60))
                old = dict(early)
                early["t"] = nt
                early["value"] = round(float(H.S_at(nt)) * (1 + early["eps"]), 2)
                changes.append(dict(op="shift", id=f"scr-{vid}-{early['n']}",
                                    originalId=f"scr-{H.pid}-{early['n']}",
                                    fromObservedAt=H.iso(old["t"]), toObservedAt=H.iso(nt),
                                    fromValue=old["value"], toValue=early["value"]))
            else:
                k = int(rng.integers(1, 4))
                add = outpatient_values(H, rng, k)
                nmax = max(s["n"] for s in V.scr)
                for a in add:
                    nmax += 1
                    a["n"] = nmax
                    changes.append(dict(op="add", id=f"scr-{vid}-{a['n']}", setting="outpatient",
                                        observedAt=H.iso(a["t"]), value=a["value"]))
                V.scr = add + V.scr
            records += stream_records(V, vid)
            variants.append(dict(variant=vid, basePatient=H.pid, kind=kind, changes=changes))
    return records, variants


def write_all(hosps, s_cf, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    (out / "truth").mkdir(exist_ok=True)
    counts = {}
    for split in ("train", "tune", "test"):
        sel = [h for h in hosps if h.split == split]
        counts[split] = len(sel)
        dump_jsonl(out / f"stream_{split}.jsonl", [r for h in sel for r in stream_records(h)])
    cf_recs, variants = make_counterfactuals(hosps, s_cf)
    dump_jsonl(out / "counterfactual.jsonl", cf_recs)
    with open(out / "counterfactual_variants.json", "w", encoding="utf-8") as f:
        json.dump(dict(description="Контрфактические варианты историй пациентов проверочного набора. "
                                   "Вариант — полный поток пациента с id <P>~cfN; changes — отличие от исходного "
                                   "потока <P> в stream_test.jsonl.",
                       variants=variants), f, ensure_ascii=False, indent=1)
    dump_jsonl(out / "truth" / "patients.jsonl", [truth_record(h) for h in hosps])
    pd.concat([latent_frame(h) for h in hosps]).to_csv(out / "truth" / "latent_hourly.csv", index=False)
    counts["counterfactual_variants"] = len(variants)
    counts["counterfactual_patients"] = len({v["basePatient"] for v in variants})
    return counts
