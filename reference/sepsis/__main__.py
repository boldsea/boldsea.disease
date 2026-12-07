"""Baseline Sepsis-3 implementation in Python over the v3 stream (document 14, R2, K8).

    reference/.venv/bin/python -m reference.sepsis --stream <stream-v3>/stream.jsonl --out reference/sepsis/out [--patients A,B] [--no-prospective]

Output:
  suspicion.csv  — per antibiotic: culture pair, suspicion time, grounds (record ids);
  sofa.csv       — per stay hour: component scores over 24 h and SOFA;
  sepsis_by_stay.csv — per stay with suspicion: sepsis, time, components, grounds;
                   prospectively: recognition time, inference at that time, number of revisions;
  meta.json.

--align <dir> (reference/mimic_code/out after records.py): data are aligned to what mimic-code sofa sees —
no lab records without hadm_id, ventilation from mimic `ventilation`, hour grid from the first heart rate. Remaining differences
from mimic-code after alignment come from the rule implementation, not the data.
"""
from __future__ import annotations

import argparse
import csv
import json
import time
from pathlib import Path

from datetime import datetime

from . import sofa as sofa_mod
from .records import Rec, fmt_time, load
from .sepsis3 import prospective, sepsis
from .sofa import COMPONENTS


def align(pts, d: Path):
    drop = {l.strip() for l in (d / "align_lab_no_hadm.csv").read_text().splitlines()[1:]}
    tm = lambda x: datetime.strptime(x[:19], "%Y-%m-%d %H:%M:%S")
    for l in (d / "align_icustay_times.csv").read_text().splitlines()[1:]:
        st, a, b = l.split(",")
        if a and b:
            sofa_mod.GRID[st] = (tm(a), tm(b))
    vent: dict[str, list[tuple[datetime, datetime]]] = {}
    for l in (d / "align_ventilation.csv").read_text().splitlines()[1:]:
        st, a, b = l.split(",")
        vent.setdefault(st, []).append((tm(a), tm(b)))
    for p in pts.values():
        for m, rs in p.recs.items():
            p.recs[m] = [r for r in rs if r.source not in drop]
        sts = [r.stay for r in p.of("Model ICUStay")]
        v = [r for r in p.of("Model Ventilation") if r.flag != "invasive"]
        for st in sts:
            for i, (a, b) in enumerate(vent.get(st, [])):
                v.append(Rec(id=f"mimic-vent-{st}-{i}", model="Model Ventilation", avail=a, t=a, ended=b, end_avail=b,
                             flag="invasive", stay=st, source=f"mimic:ventilation:{st}"))
        p.recs["Model Ventilation"] = sorted(v, key=lambda r: r.t)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stream", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--patients", default="")
    ap.add_argument("--no-prospective", action="store_true")
    ap.add_argument("--align", default="")
    a = ap.parse_args()
    t0 = time.time()
    pts = load(a.stream, set(a.patients.split(",")) if a.patients else None)
    if a.align:
        align(pts, Path(a.align))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    sus_rows, sofa_rows, stay_rows = [], [], []
    for P in sorted(pts):
        p = pts[P]
        sus, sofa, found = sepsis(p)
        course = {} if a.no_prospective else prospective(p, found)
        for x in sus:
            sus_rows.append({
                "patient": P, "ab_id": x.abx_order, "antibiotic": x.abx.id, "drug": x.abx.drug,
                "antibiotic_time": fmt_time(x.abx.t), "stay_id": x.stay, "suspected": int(x.suspected),
                "culture": x.culture.id if x.culture else "", "culture_time": fmt_time(x.culture.t) if x.culture else "",
                "culture_before": int(x.culture_before) if x.culture else "",
                "suspected_infection_time": fmt_time(x.time),
                "pair_known_at": fmt_time(max(x.abx.avail, x.culture.avail)) if x.culture else ""})
        for st, hours in sofa.items():
            for h in hours:
                sofa_rows.append({"patient": P, "stay_id": st, "hr": h.hr, "endtime": fmt_time(h.end),
                                  **{k: h.comp[k].score if h.comp[k].score is not None else "" for k in COMPONENTS},
                                  **{f"{k}_24hours": h.day[k].score for k in COMPONENTS}, "sofa_24hours": h.sofa})
        for st in sofa:
            has_sus = any(x.suspected and x.stay == st for x in sus)
            f, c = found.get(st), course.get(st)
            if not has_sus and not f:
                continue
            row = {"patient": P, "stay_id": st, "sepsis3": int(f is not None)}
            if f:
                row.update({"suspected_infection_time": fmt_time(f.suspicion.time),
                            "antibiotic_time": fmt_time(f.suspicion.abx.t),
                            "culture_time": fmt_time(f.suspicion.culture.t), "sofa_time": fmt_time(f.hour.end),
                            "sofa_score": f.hour.sofa, **{k: f.hour.day[k].score for k in COMPONENTS},
                            "basis": json.dumps({"antibiotic": f.suspicion.abx.id, "culture": f.suspicion.culture.id,
                                                 **{k: list(v) for k, v in f.basis.items() if v}})})
            if c:
                row.update({"recognized_at": fmt_time(c.recognized_at),
                            "recognized_suspicion_time": fmt_time(c.first.suspicion.time) if c.first else "",
                            "recognized_sofa_time": fmt_time(c.first.hour.end) if c.first else "",
                            # inference changes after recognition (suspicion time or sofa_time, or inference withdrawn)
                            "revisions": max(0, len(c.revisions) - 1 - next((i for i, r in enumerate(c.revisions) if r[1]), len(c.revisions))),
                            "course": json.dumps([[fmt_time(t), fmt_time(s), fmt_time(h)] for t, s, h in c.revisions])})
            stay_rows.append(row)

    def write(name, rows):
        cols = []
        for r in rows:
            cols += [k for k in r if k not in cols]
        with open(out / name, "w", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=cols)
            w.writeheader()
            w.writerows(rows)

    write("suspicion.csv", sus_rows)
    write("sofa.csv", sofa_rows)
    write("sepsis_by_stay.csv", stay_rows)
    meta = {"stream": a.stream, "align": a.align, "patients": len(pts), "prospective": not a.no_prospective,
            "seconds": round(time.time() - t0, 1), "stays_with_suspicion": len(stay_rows),
            "sepsis3": sum(r["sepsis3"] for r in stay_rows)}
    (out / "meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
