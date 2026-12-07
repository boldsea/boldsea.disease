"""Hourly SOFA per ICU stay, mimic-code `sofa` conventions (303d26c), over stream records.

Differences from mimic-code that come from the data, not the rules (comparison classes — README):
- hour grid from the stay's `startedAt` (mimic: from the first heart rate, `icustay_times`);
- lab records without hadm_id (emergency department) are in the stream, not in mimic sofa;
- ventilation — procedure intervals (mimic: `ventilation` from ventilator settings);
- hourly urine output split by the adapter (mimic: raw `outputevents` rows).

Each hour component has grounds: the ids of the records that gave the value (`Comp.basis`).
"""
from __future__ import annotations

from bisect import bisect_left, bisect_right
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Optional

from .records import Patient, Rec

H = timedelta(hours=1)
COMPONENTS = ("respiration", "coagulation", "liver", "cardiovascular", "cns", "renal")
VASO = ("epinephrine", "norepinephrine", "dopamine", "dobutamine")


@dataclass
class Comp:
    score: Optional[int]
    basis: tuple[str, ...] = ()


@dataclass
class Hour:
    hr: int
    end: datetime
    comp: dict[str, Comp] = field(default_factory=dict)      # hour score (may be None)
    day: dict[str, Comp] = field(default_factory=dict)       # maximum over 24 h, None → 0 (as mimic)

    @property
    def sofa(self) -> int:
        return sum(c.score for c in self.day.values())


@dataclass
class Stay:
    stay: str
    intime: datetime
    outtime: Optional[datetime]
    rec_id: str
    grid_in: Optional[datetime] = None      # start and end of the hour grid, if not intime / outtime (--align)
    grid_out: Optional[datetime] = None


GRID: dict[str, tuple[datetime, datetime]] = {}     # stay → (first, last heart rate) from mimic (--align)


def stays(p: Patient) -> list[Stay]:
    out = []
    for r in p.of("Model ICUStay"):
        g = GRID.get(r.stay)
        out.append(Stay(r.stay, r.t, r.ended, r.id, *(g or (None, None))))
    return out


def _trunc(t: datetime) -> datetime:
    return t.replace(minute=0, second=0, microsecond=0)


def grid(s: Stay, until: Optional[datetime] = None) -> list[tuple[int, datetime]]:
    """Hours from −24 to the end of the stay; hour end — `endtime`, window (endtime − 1 h, endtime]."""
    gin = s.grid_in or s.intime
    t0 = gin if _trunc(gin) == gin else _trunc(gin) + H
    out = s.grid_out or s.outtime or until or gin
    n = int((_trunc(out) - _trunc(gin)) / H)
    hours = [(hr, t0 + hr * H) for hr in range(-24, n + 1)]
    if until is not None:
        hours = [(hr, e) for hr, e in hours if e <= until]
    return hours


class Series:
    """Records sorted by time, with window (a, b] selection."""

    def __init__(self, recs: list[Rec], key=lambda r: r.t):
        self.recs = sorted(recs, key=key)
        self.ts = [key(r) for r in self.recs]

    def window(self, a: datetime, b: datetime) -> list[Rec]:
        return self.recs[bisect_right(self.ts, a):bisect_right(self.ts, b)]

    def closed(self, a: datetime, b: datetime) -> list[Rec]:
        return self.recs[bisect_left(self.ts, a):bisect_right(self.ts, b)]


def _in_stay(r: Rec, s: Stay, t: Optional[datetime]) -> bool:
    end = s.outtime or datetime.max
    return t is not None and s.intime <= t < end


def gcs_rows(recs: list[Rec]) -> list[tuple[datetime, int, tuple[str, ...]]]:
    """mimic-code gcs: components by charting time; the previous row within 6 h fills in;
    verbal "No Response-ETT" = 0, and then GCS = 15."""
    by_t: dict[datetime, dict] = {}
    for r in recs:
        d = by_t.setdefault(r.t, {"ids": []})
        d["ids"].append(r.id)
        if r.model == "Model GCS Verbal":
            d["v"] = 0 if r.flag == "unable" else r.value
        elif r.model == "Model GCS Motor":
            d["m"] = r.value
        elif r.model == "Model GCS Eye":
            d["e"] = r.value
    rows, prev, prev_t = [], None, None
    for t in sorted(by_t):
        b = by_t[t]
        b2 = prev if prev is not None and prev_t > t - timedelta(hours=6) else {}
        v, m, e = b.get("v"), b.get("m"), b.get("e")
        if v == 0 or (v is None and b2.get("v") == 0):
            g = 15
        elif b2.get("v") == 0:
            g = (m if m is not None else 6) + (v if v is not None else 5) + (e if e is not None else 4)
        else:
            g = ((m if m is not None else b2.get("m", 6) if b2.get("m") is not None else 6)
                 + (v if v is not None else b2.get("v") if b2.get("v") is not None else 5)
                 + (e if e is not None else b2.get("e") if b2.get("e") is not None else 4))
        rows.append((t, int(g), tuple(b["ids"]) + (tuple(b2.get("ids", ())) if b2 else ())))
        prev, prev_t = b, t
    return rows


def score_stay(p: Patient, s: Stay, until: Optional[datetime] = None, only: Optional[set] = None) -> list[Hour]:
    """Stay hours with hr ≥ 0. `until` — prospective view: only hours ended by that moment;
    for an interval without a known end (infusion, ventilation) the end is `until`.
    `only` — a set of hour ends: scores only for these hours (all hr, without the 24 h maximum;
    for incremental recomputation, bitemporal.py)."""
    open_end = until

    def end_of(r: Rec) -> Optional[datetime]:
        return r.ended if r.ended is not None else open_end

    # data
    adm = p.admitted or datetime.min
    plt = Series(p.of("Model Platelets"))
    bili = Series(p.of("Model Bilirubin"))
    cr = Series([r for r in p.of("Model Creatinine") if r.t >= adm and r.setting == "inpatient"])
    pao2 = Series(p.of("Model PaO2"))
    fio2_lab = {r.t: r for r in p.of("Model FiO2") if r.source.startswith("mimic:labevents:")}
    fio2_ch = Series([r for r in p.of("Model FiO2") if r.source.startswith("mimic:chartevents:")])
    vent = [r for r in p.of("Model Ventilation") if r.flag == "invasive" and (r.stay == s.stay if r.stay else _in_stay(r, s, r.t))]
    vaso = {d: [r for r in p.of("Model Vasopressor") if r.drug == d and (r.stay == s.stay if r.stay else _in_stay(r, s, r.t))]
            for d in VASO}
    # MAP: mean over items at one time (mimic vitalsign), then minimum over the hour
    mbp: dict[datetime, list[Rec]] = {}
    for r in p.of("Model MAP"):
        if r.stay == s.stay and r.value is not None and 0 < r.value < 300:
            mbp.setdefault(r.t, []).append(r)
    mbp_rows = sorted((t, sum(x.value for x in rs) / len(rs), tuple(x.id for x in rs)) for t, rs in mbp.items())
    mbp_ts = [x[0] for x in mbp_rows]
    gcs = gcs_rows([r for r in p.of("Model GCS Eye") + p.of("Model GCS Verbal") + p.of("Model GCS Motor")
                    if r.stay == s.stay])
    gcs_ts = [x[0] for x in gcs]
    uo = Series([r for r in p.of("Model UrineOutput") if r.stay == s.stay])

    # PaO2/FiO2: FiO2 of the same specimen (lab, same time), otherwise the last bedside one within 4 h
    pf_rows = []
    for r in pao2.recs:
        f = fio2_lab.get(r.t)
        if f is None:
            ch = fio2_ch.closed(r.t - timedelta(hours=4), r.t)
            f = ch[-1] if ch else None
        if f is None or not f.value:
            continue
        v = next((x for x in vent if x.t <= r.t <= (end_of(x) or x.t)), None)
        pf_rows.append((r.t, r.value / f.value, v is not None, (r.id, f.id) + ((v.id,) if v else ())))
    pf_ts = [x[0] for x in pf_rows]

    def rows_in(ts, rows, a, b):
        return rows[bisect_right(ts, a):bisect_right(ts, b)]

    hours: list[Hour] = []
    for hr, end in grid(s, until):
        if only is not None and end not in only:
            continue
        a = end - H
        h = Hour(hr, end)
        # respiration
        pf = rows_in(pf_ts, pf_rows, a, end)
        nv = min((x for x in pf if not x[2]), key=lambda x: x[1], default=None)
        vv = min((x for x in pf if x[2]), key=lambda x: x[1], default=None)
        rv, rn = (vv[1] if vv else None), (nv[1] if nv else None)
        if rv is not None and rv < 100:
            sc, b = 4, vv
        elif rv is not None and rv < 200:
            sc, b = 3, vv
        elif rn is not None and rn < 300:
            sc, b = 2, nv
        elif rv is not None and rv < 300:
            sc, b = 2, vv
        elif rn is not None and rn < 400:
            sc, b = 1, nv
        elif rv is not None and rv < 400:
            sc, b = 1, vv
        elif rv is None and rn is None:
            sc, b = None, None
        else:
            sc, b = 0, vv or nv
        h.comp["respiration"] = Comp(sc, b[3] if b else ())
        # coagulation, liver
        x = min(plt.window(a, end), key=lambda r: r.value, default=None)
        h.comp["coagulation"] = Comp(None if x is None else 4 if x.value < 20 else 3 if x.value < 50 else
                                     2 if x.value < 100 else 1 if x.value < 150 else 0, (x.id,) if x else ())
        x = max(bili.window(a, end), key=lambda r: r.value, default=None)
        h.comp["liver"] = Comp(None if x is None else 4 if x.value >= 12 else 3 if x.value >= 6 else
                               2 if x.value >= 2 else 1 if x.value >= 1.2 else 0, (x.id,) if x else ())
        # cardiovascular: infusions active at hour end (start < end ≤ stop)
        rate, rid = {}, {}
        for d in VASO:
            act = [r for r in vaso[d] if r.t < end and end_of(r) is not None and end <= end_of(r)]
            if act:
                top = max(act, key=lambda r: r.value)
                rate[d], rid[d] = top.value, top.id
        mp = rows_in(mbp_ts, mbp_rows, a, end)
        mmin = min(mp, key=lambda x: x[1], default=None)
        dop, epi, nor, dob = (rate.get(k) for k in ("dopamine", "epinephrine", "norepinephrine", "dobutamine"))
        gt = lambda v, th: v is not None and v > th
        le = lambda v, th: v is not None and v <= th
        if gt(dop, 15) or gt(epi, 0.1) or gt(nor, 0.1):
            sc = 4
        elif gt(dop, 5) or le(epi, 0.1) or le(nor, 0.1):
            sc = 3
        elif gt(dop, 0) or gt(dob, 0):
            sc = 2
        elif mmin is not None and mmin[1] < 70:
            sc = 1
        elif mmin is None and not rate:
            sc = None
        else:
            sc = 0
        basis = tuple(rid.values()) if sc and sc >= 2 else (mmin[2] if mmin else ()) + tuple(rid.values())
        h.comp["cardiovascular"] = Comp(sc, basis)
        # CNS
        g = rows_in(gcs_ts, gcs, a, end)
        gm = min(g, key=lambda x: x[1], default=None)
        h.comp["cns"] = Comp(None if gm is None else 1 if 13 <= gm[1] <= 14 else 2 if 10 <= gm[1] <= 12 else
                             3 if 6 <= gm[1] <= 9 else 4 if gm[1] < 6 else 0, gm[2] if gm else ())
        # renal: creatinine over the hour; urine output over 24 h if 22–30 h are covered
        x = max(cr.window(a, end), key=lambda r: r.value, default=None)
        u24, ub = None, ()
        for r in uo.window(a, end):
            w = uo.closed(r.t - timedelta(hours=23), r.t)
            if 22 <= len(w) <= 30:
                v = sum(z.value for z in w) / len(w) * 24
                if u24 is None or v > u24:
                    u24, ub = v, tuple(z.id for z in w)
        c = x.value if x else None
        if c is not None and c >= 5.0:
            sc, b = 4, (x.id,)
        elif u24 is not None and u24 < 200:
            sc, b = 4, ub
        elif c is not None and c >= 3.5:
            sc, b = 3, (x.id,)
        elif u24 is not None and u24 < 500:
            sc, b = 3, ub
        elif c is not None and c >= 2.0:
            sc, b = 2, (x.id,)
        elif c is not None and c >= 1.2:
            sc, b = 1, (x.id,)
        elif c is None and u24 is None:
            sc, b = None, ()
        else:
            sc, b = 0, ((x.id,) if x else ()) + ub
        h.comp["renal"] = Comp(sc, b)
        hours.append(h)
    if only is not None:
        return hours

    # maximum over 24 h (current and 23 previous), missing → 0
    for i, h in enumerate(hours):
        win = hours[max(0, i - 23):i + 1]
        for k in COMPONENTS:
            best = max((w.comp[k] for w in win if w.comp[k].score is not None), key=lambda c: c.score, default=None)
            h.day[k] = Comp(best.score, best.basis) if best else Comp(0, ())
    return [h for h in hours if h.hr >= 0]
