"""Bitemporal table of Sepsis-3 inferences from a single pass (document 17, Ph2; EFFORT.md).

The prospective mode `sepsis3.prospective` computes the as-of-t view by full recomputation at each t.
Here is how an engineer would do it: one pass over data arrival times, at each one recomputing
only the affected hours, and each inference is stored as a row with recording and revocation times (`tx_from`, `tx_to`).
The view at t is a table filter: `tx_from ≤ t < tx_to`. The valid time of an inference is in its key (SOFA hour end,
suspicion time, `sofa_time`).

Table rows:
- ("comp", stay, hour end, component) → (hour score, grounds);
- ("day", stay, hour end, component) → (maximum over 24 h, grounds);
- ("sus", antibiotic) → (sequence number, stay, culture, "before" culture, suspicion time);
- ("sepsis", stay) → (suspicion time, antibiotic, culture, sofa_time, SOFA score).

What a new record or a field that became known late affects (hours by hour end, window (end − 1 h, end]):
- platelets, bilirubin, creatinine, PaO₂, MAP, lab FiO₂ — the hour of its own time;
- bedside FiO₂ — PaO₂ hours in the next 4 h; GCS — the next 6 h (row carry-over); urine output — the next 23 h;
- infusion and ventilation — from start to the current moment; their end — the hours after the end;
- stay — all its hours; antibiotic and culture — suspicions only;
- new hours — those ended by t; maximum over 24 h — for 23 h after the affected hours.
The affected-hours rules are hand-written from the code of `sofa.py`: when a rule changes they must change with it.
Check — `--check`: comparison with full recomputation at each t.
"""
from __future__ import annotations

import random
from bisect import bisect_left, bisect_right, insort
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from typing import Optional

from .records import Patient, Rec
from .sepsis3 import Sepsis, _sepsis_one, suspicions
from .sofa import COMPONENTS, Comp, Hour, grid, score_stay, stays

H = timedelta(hours=1)
FAR = datetime.max
POINT = {"Model Platelets", "Model Bilirubin", "Model Creatinine", "Model PaO2", "Model MAP"}
AHEAD = {"Model GCS Eye": 6, "Model GCS Verbal": 6, "Model GCS Motor": 6, "Model UrineOutput": 23}
INTERVAL = {"Model Ventilation", "Model Vasopressor"}


@dataclass
class Version:
    value: tuple
    tx_from: datetime
    tx_to: Optional[datetime] = None


class Table:
    """Bitemporal table: each key has a value history with recording and revocation times."""

    def __init__(self):
        self.hist: dict[tuple, list[Version]] = {}

    def put(self, key: tuple, value: tuple, t: datetime):
        h = self.hist.setdefault(key, [])
        if h and h[-1].tx_to is None:
            if h[-1].value == value:
                return
            h[-1].tx_to = t
        h.append(Version(value, t))

    def drop(self, key: tuple, t: datetime):
        h = self.hist.get(key)
        if h and h[-1].tx_to is None:
            h[-1].tx_to = t

    def current(self) -> dict[tuple, tuple]:
        return {k: h[-1].value for k, h in self.hist.items() if h[-1].tx_to is None}

    def as_of(self, t: datetime) -> dict[tuple, tuple]:
        """As-of-t view: versions with tx_from ≤ t < tx_to."""
        out = {}
        for k, h in self.hist.items():
            i = bisect_right([v.tx_from for v in h], t) - 1
            if i >= 0 and (h[i].tx_to is None or t < h[i].tx_to):
                out[k] = h[i].value
        return out

    def rows(self) -> int:
        return sum(len(h) for h in self.hist.values())


def _ceil(t: datetime) -> datetime:
    f = t.replace(minute=0, second=0, microsecond=0)
    return f if f == t else f + H


def _visible(r: Rec, t: datetime) -> Optional[Rec]:
    """A record as known by t (same as Patient.known)."""
    if r.avail > t:
        return None
    if r.end_avail is not None and r.end_avail > t:
        r = replace(r, ended=None, end_avail=None)
    if r.result_avail is not None and r.result_avail > t:
        r = replace(r, result="", result_avail=None)
    return r


def _touched(old: Optional[Rec], new: Rec) -> Optional[tuple[datetime, datetime]]:
    """Hour ends [from, to] affected by the record; None — no hours affected; FAR — up to the current moment."""
    m = new.model
    if m in POINT or (m == "Model FiO2" and new.source.startswith("mimic:labevents:")):
        return _ceil(new.t), _ceil(new.t)
    if m == "Model FiO2":
        return _ceil(new.t), _ceil(new.t + timedelta(hours=4))
    if m in AHEAD:
        return _ceil(new.t), _ceil(new.t + timedelta(hours=AHEAD[m]))
    if m in INTERVAL:
        if old is None:
            return _ceil(new.t), FAR
        return (_ceil(new.ended), FAR) if new.ended is not None else None
    return None


@dataclass
class StayState:
    hours: dict[datetime, Hour] = field(default_factory=dict)     # hour end → hour scores (all hr)
    day: dict[datetime, dict[str, Comp]] = field(default_factory=dict)
    high: list[datetime] = field(default_factory=list)            # hour ends (hr ≥ 0) with SOFA ≥ 2, in order


def _choose(s, sus, st: StayState):
    """Same as sepsis3.choose, but over the suspicion window in the sorted hours with SOFA ≥ 2, without scanning all hours."""
    best = None
    for x in sus:
        i = bisect_left(st.high, x.time - timedelta(hours=48))
        if i < len(st.high) and st.high[i] <= x.time + timedelta(hours=24):
            e = st.high[i]
            key = (x.time, x.abx.t, x.culture.t, e)
            if best is None or key < best[0]:
                best = (key, x, e)
    if best is None:
        return None
    _, x, e = best
    return Sepsis(s.stay, x, Hour(st.hours[e].hr, e, st.hours[e].comp, st.day[e]))


def _key(r: Rec):
    return (r.t or r.avail, r.id)


def run(p: Patient, check: bool = False, rng: Optional[random.Random] = None) -> tuple[Table, dict]:
    """One pass over the patient's data arrival times. `check` — comparison with full recomputation at each t
    (within the window that prospective computes) and `as_of` views at random t against snapshots."""
    tab = Table()
    k = Patient(p.patient, p.admitted, p.discharged)
    pos: dict[str, Rec] = {}                                   # id → visible record version
    at: dict[datetime, list[Rec]] = {}
    for rs in p.recs.values():
        for r in rs:
            for x in {r.avail, r.end_avail, r.result_avail} - {None}:
                at.setdefault(x, []).append(r)
    state: dict[str, StayState] = {}
    stats = {"times": 0, "hours_scored": 0, "checked": 0, "diff": 0, "slices": 0, "slice_diff": 0}
    scope = {}
    if check:
        sus_final = suspicions(p, stays(p))
        for s in stays(p):
            if any(x.suspected and x.stay == s.stay for x in sus_final):
                scope[s.stay] = (s.intime - timedelta(hours=72), (s.outtime or s.intime) + timedelta(hours=72))
    times = sorted(at)
    probe = set(rng.sample(times, 1)) if rng and times and check else set()
    snaps = {}
    for t in times:
        stats["times"] += 1
        ranges, full = [], False
        for r in at[t]:
            v = _visible(r, t)
            if v is None:
                continue
            old = pos.get(r.id)
            if old == v:
                continue
            lst = k.recs.setdefault(r.model, [])
            if old is not None:
                lst.remove(old)
            insort(lst, v, key=_key)
            pos[r.id] = v
            if r.model == "Model ICUStay":
                full = True
            rg = _touched(old, v)
            if rg:
                ranges.append(rg)
        sts = stays(k)
        for s in sts:
            st = state.setdefault(s.stay, StayState())
            ends = {e: hr for hr, e in grid(s, t)}
            dirty = {e for e in ends if full or e not in st.hours or any(a <= e <= b for a, b in ranges)}
            for e in [e for e in st.hours if e not in ends]:
                del st.hours[e]
                if e in st.day:
                    del st.day[e]
                    if e in st.high:
                        st.high.remove(e)
                    for c in COMPONENTS:
                        tab.drop(("comp", s.stay, e, c), t)
                        tab.drop(("day", s.stay, e, c), t)
            if not dirty:
                continue
            for h in score_stay(k, s, t, only=dirty):
                st.hours[h.end] = h
            stats["hours_scored"] += len(dirty)
            lo, hi = min(dirty), max(dirty) + 23 * H
            for e in sorted(ends):
                if e < lo or e > hi or ends[e] < 0:
                    continue
                win = [st.hours[w] for w in (e - i * H for i in range(23, -1, -1)) if w in st.hours]
                day = {}
                for c in COMPONENTS:
                    best = max((w.comp[c] for w in win if w.comp[c].score is not None), key=lambda x: x.score, default=None)
                    day[c] = Comp(best.score, best.basis) if best else Comp(0, ())
                st.day[e] = day
                hit = sum(c.score for c in day.values()) >= 2
                i = bisect_left(st.high, e)
                there = i < len(st.high) and st.high[i] == e
                if hit and not there:
                    st.high.insert(i, e)
                elif there and not hit:
                    st.high.pop(i)
                h = st.hours[e]
                for c in COMPONENTS:
                    tab.put(("comp", s.stay, e, c), (h.comp[c].score, h.comp[c].basis), t)
                    tab.put(("day", s.stay, e, c), (day[c].score, day[c].basis), t)
        sus = suspicions(k, sts)
        for x in sus:
            tab.put(("sus", x.abx.id), (x.abx_order, x.stay, x.culture.id if x.culture else "", x.culture_before, x.time), t)
        for s in sts:
            st = state[s.stay]
            sx = [x for x in sus if x.suspected and x.stay == s.stay]
            if not sx:
                tab.drop(("sepsis", s.stay), t)
                continue
            f = _choose(s, sx, st)
            if f:
                tab.put(("sepsis", s.stay), (f.suspicion.time, f.suspicion.abx.id, f.suspicion.culture.id, f.hour.end, f.hour.sofa), t)
            else:
                tab.drop(("sepsis", s.stay), t)
        if check:
            _check(p, t, tab, scope, stats)
            if t in probe:
                snaps[t] = tab.current()
    for t, snap in snaps.items():
        stats["slices"] += 1
        stats["slice_diff"] += int(tab.as_of(t) != snap)
    return tab, stats


def _check(p: Patient, t: datetime, tab: Table, scope: dict, stats: dict):
    """Full recomputation at t (as prospective) against the current table rows."""
    live = [st for st, (lo, hi) in scope.items() if lo <= t <= hi]
    if not live:
        return
    kn = p.known(t)
    sts = {s.stay: s for s in stays(kn)}
    sus = suspicions(kn, list(sts.values()))
    cur = tab.current()
    exp, got = {}, {}
    for x in sus:
        exp[("sus", x.abx.id)] = (x.abx_order, x.stay, x.culture.id if x.culture else "", x.culture_before, x.time)
    got.update({key: v for key, v in cur.items() if key[0] == "sus"})
    for st in live:
        got.update({key: v for key, v in cur.items() if key[0] != "sus" and key[1] == st})
        if st not in sts:
            continue
        _, hours, f = _sepsis_one(kn, sts[st], [x for x in sus if x.suspected and x.stay == st], t)
        for h in hours:
            for c in COMPONENTS:
                exp[("comp", st, h.end, c)] = (h.comp[c].score, h.comp[c].basis)
                exp[("day", st, h.end, c)] = (h.day[c].score, h.day[c].basis)
        if f:
            exp[("sepsis", st)] = (f.suspicion.time, f.suspicion.abx.id, f.suspicion.culture.id, f.hour.end, f.hour.sofa)
    stats["checked"] += 1
    if exp != got:
        stats["diff"] += 1
        if stats["diff"] <= 3:
            bad = sorted({*exp, *got} - {key for key in exp if exp.get(key) == got.get(key)}, key=str)[:5]
            print(f"  расхождение {p.patient} {t}: " + "; ".join(f"{b}: {exp.get(b)} / {got.get(b)}" for b in bad))


def course(tab: Table, stay: str) -> list[tuple[datetime, Optional[datetime], Optional[datetime]]]:
    """History of the stay's sepsis inference from the table: (time, suspicion time, sofa_time); withdrawal — (time, None, None)."""
    out = []
    for v in tab.hist.get(("sepsis", stay), []):
        if out and out[-1][0] == v.tx_from and out[-1][1] is None:
            out.pop()
        if not out or out[-1][1:] != (v.value[0], v.value[3]):        # as prospective: change of suspicion time or sofa_time
            out.append((v.tx_from, v.value[0], v.value[3]))
        if v.tx_to is not None:
            out.append((v.tx_to, None, None))
    return out


def main():
    """reference/.venv/bin/python -m reference.sepsis.bitemporal --stream <stream.jsonl> --out <dir> [--check] [--patients A,B]

    Output: bitemporal.csv (table rows), course.csv (sepsis inference history from the table), meta.json.
    --base <dir> — compare the inference history with the prospective recomputation (`sepsis_by_stay.csv` from `python -m reference.sepsis`)."""
    import argparse
    import csv
    import json
    import time

    from .records import fmt_time, load

    ap = argparse.ArgumentParser()
    ap.add_argument("--stream", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--patients", default="")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    t0 = time.time()
    pts = load(a.stream, set(a.patients.split(",")) if a.patients else None)
    t_load = time.time() - t0
    rng = random.Random(1)
    out = __import__("pathlib").Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    total = {"rows": 0, "keys": 0}
    courses = {}
    t1 = time.time()
    with open(out / "bitemporal.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["patient", "kind", "stay_or_abx", "valid", "component", "value", "tx_from", "tx_to"])
        for P in sorted(pts):
            tab, st = run(pts[P], a.check, rng)
            for key, v in st.items():
                total[key] = total.get(key, 0) + v
            total["rows"] += tab.rows()
            total["keys"] += len(tab.hist)
            for key, h in tab.hist.items():
                valid = fmt_time(key[2]) if key[0] in ("comp", "day") else ""
                comp = key[3] if key[0] in ("comp", "day") else ""
                for ver in h:
                    val = [fmt_time(x) if isinstance(x, datetime) else x for x in ver.value]
                    w.writerow([P, key[0], key[1], valid, comp, json.dumps(val, ensure_ascii=False),
                                fmt_time(ver.tx_from), fmt_time(ver.tx_to)])
                if key[0] == "sepsis":
                    courses[(P, key[1])] = course(tab, key[1])
    total["seconds_pass"] = round(time.time() - t1, 1)
    total["seconds_load"] = round(t_load, 1)
    with open(out / "course.csv", "w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["patient", "stay_id", "recognized_at", "course"])
        for (P, s), c in sorted(courses.items()):
            first = next((x[0] for x in c if x[1]), None)
            w.writerow([P, s, fmt_time(first), json.dumps([[fmt_time(x) for x in r] for r in c])])
    if a.base:
        diff, n = [], 0
        for row in csv.DictReader(open(__import__("pathlib").Path(a.base) / "sepsis_by_stay.csv")):
            if a.patients and row["patient"] not in pts:
                continue
            n += 1
            base = [r for r in json.loads(row.get("course") or "[]")]
            while base and not base[0][1]:
                base.pop(0)                       # prospective starts the history when the suspicion appears
            mine = [[fmt_time(x) for x in r] for r in courses.get((row["patient"], row["stay_id"]), [])]
            if base != mine:
                diff.append((row["patient"], row["stay_id"], base, mine))
        total["course_compared"], total["course_diff"] = n, len(diff)
        for d in diff[:5]:
            print("  ход различается:", *d)
    (out / "meta.json").write_text(json.dumps({"stream": a.stream, "patients": len(pts), "check": a.check, **total},
                                              indent=1, ensure_ascii=False))
    print(json.dumps(total, ensure_ascii=False))


if __name__ == "__main__":
    main()
