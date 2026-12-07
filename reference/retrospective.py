"""Retrospective variant following mimic-code conventions (MIMIC-IV, concepts/organfailure):
`kdigo_creatinine`, `kdigo_uo`, `kdigo_stages`; for the `admissionMin` policy —
a baseline in the spirit of `creatinine_baseline` (minimum over the whole admission).

Everything is computed over the full history: `availableAt` is ignored, the recognition
time equals the observation time. Differences from the prospective variant are
in the README.
"""
from __future__ import annotations

import bisect
from collections import defaultdict
from datetime import datetime, timedelta
from statistics import mean
from typing import Optional

from . import kdigo
from .kdigo import ObsResult, Settings
from .stream import CREATININE, RRT_MODEL, URINE, Measurement, PatientData

POLICIES = ("min7d", "admissionMin")

D7 = timedelta(days=7)
H48 = timedelta(hours=48)
SCR_MAX_VALID = 150.0          # kdigo_creatinine: valuenum <= 150
SCR_NORMAL_MAX = 1.1           # creatinine_baseline: scr_min <= 1.1


def mimic_creatinine_stage(creat: float, low7: Optional[float], low48: Optional[float]
                           ) -> tuple[int, str]:
    """CASE from kdigo_stages.cr_stg. Comparisons with NULL are false → ELSE 0."""
    ge = kdigo.ge
    if low7 is not None and ge(creat, low7 * 3.0):
        return 3, "ratio>=3.0"
    if ge(creat, 4.0) and ((low48 is not None and ge(3.7, low48))
                           or (low7 is not None and ge(creat, 1.5 * low7))):
        return 3, "scr>=4.0&acute"
    if low7 is not None and ge(creat, low7 * 2.0):
        return 2, "ratio>=2.0"
    if low48 is not None and ge(creat, low48 + 0.3):
        return 1, "rise>=0.3/48h"
    if low7 is not None and ge(creat, low7 * 1.5):
        return 1, "ratio>=1.5"
    return 0, ""


def mimic_creatinine_criteria(creat: float, low7: Optional[float], low48: Optional[float]
                              ) -> dict[str, int]:
    """The same CASE split by criteria (Ss2)."""
    ge = kdigo.ge
    high = ge(creat, 4.0)
    rise = low48 is not None and ge(creat, low48 + 0.3)
    acute48 = low48 is not None and ge(3.7, low48)
    r = (lambda k: low7 is not None and ge(creat, low7 * k))
    s_abs = 3 if (high and acute48) else 1 if rise else 0
    s_rat = 3 if (r(3.0) or (high and r(1.5))) else 2 if r(2.0) else 1 if r(1.5) else 0
    return {kdigo.SCR_ABSOLUTE: s_abs, kdigo.SCR_RATIO: s_rat}


def _creatinine_series(p: PatientData) -> list[tuple[datetime, float, list[str]]]:
    """cr CTE: values from (admission − 7 days) to discharge, ≤ 150, mean per charttime."""
    by_t: dict[datetime, list[Measurement]] = defaultdict(list)
    for m in p.creatinine:
        if m.value > SCR_MAX_VALID:
            continue
        if p.admitted is not None and m.observed < p.admitted - D7:
            continue
        if p.discharged is not None and m.observed > p.discharged:
            continue
        by_t[m.observed].append(m)
    return [(t, mean(x.value for x in ms), [x.id for x in ms]) for t, ms in sorted(by_t.items())]


def _admission_baseline(p: PatientData, series) -> tuple[Optional[float], str]:
    """creatinine_baseline: minimum over the admission (with look-ahead);
    if it is > 1.1 and an imputed baseline exists — the imputed one (instead of MDRD)."""
    vals = [v for t, v, _ in series if p.in_admission(t)]
    if not vals:
        return (p.imputed, "imputed") if p.imputed is not None else (None, "")
    scr_min = min(vals)
    if scr_min <= SCR_NORMAL_MAX + kdigo.EPS or p.imputed is None:
        return scr_min, "admissionMin"
    return p.imputed, "imputed"


def _weight_at(t: datetime, p: PatientData) -> Optional[float]:
    """weight_durations: each weight applies from its own time until the next one,
    the first one retroactively from admission; none after discharge."""
    if not p.weights:
        return None
    if p.discharged is not None and t > p.discharged:
        return None
    ws = sorted(p.weights, key=lambda w: w.observed)
    prior = [w for w in ws if w.observed < t]
    return prior[-1].value if prior else ws[0].value


def evaluate_patient(p: PatientData, policy: str = "min7d",
                     settings: Optional[Settings] = None) -> list[ObsResult]:
    settings = settings or Settings()
    if policy not in POLICIES:
        raise ValueError(f"retrospective variant: policy {policy!r} is not supported; available: {POLICIES}")
    out: list[ObsResult] = []
    excluded = p.chronic_dialysis
    series = _creatinine_series(p)
    adm_base = _admission_baseline(p, series) if policy == "admissionMin" else (None, "")
    by_id = {}
    for t, v, ids in series:
        low48 = [x for tt, x, _ in series if t - H48 <= tt < t]
        low7 = [x for tt, x, _ in series if t - D7 <= tt < t]
        l48 = min(low48) if low48 else None
        l7 = min(low7) if low7 else None
        if policy == "admissionMin":
            base, method = adm_base
        else:
            base, method = l7, ("min7d" if l7 is not None else "")
        stage, basis = mimic_creatinine_stage(v, base, l48)
        crit = mimic_creatinine_criteria(v, base, l48)
        for i in ids:
            by_id[i] = (stage, basis, base, method, l7, l48, v, crit)

    for c in p.creatinine:
        o = ObsResult(id=c.id, patient=p.patient, model=CREATININE, observed=c.observed,
                      available=c.available, value=c.value,
                      in_admission=p.in_admission(c.observed) and not excluded)
        if excluded:
            o.missing = ["chronicDialysis"]
        elif o.in_admission and c.id in by_id:
            stage, o.basis, o.baseline, o.baseline_method, l7, l48, v, o.criteria = by_id[c.id]
            o.stage = stage
            o.on_rrt = any(r.active_overlaps(c.observed, c.observed) for r in p.rrt)
            if o.baseline is None and l48 is None:
                # mimic-code sets 0 (ELSE); we mark what was missing
                o.missing = ["baseline", "creatinine48h"]
                o.note = "mimic: no comparator -> stage 0"
            if v != c.value:
                o.note = (o.note + "; " if o.note else "") + f"averaged with same charttime: {v:g}"
        elif o.in_admission:
            o.note = "excluded by kdigo_creatinine filter"
        else:
            o.note = "outside admission (history)"
            if c.id in by_id:   # for the left bound of the start (D10.5)
                st, _, base, _, _, l48, _, _ = by_id[c.id]
                o.pre_normal = None if (base is None and l48 is None) else st == 0
        _recognized_at_observation(o)
        out.append(o)

    # kdigo_uo: PARTITION BY stay_id; window RANGE [t − W, t] within the stay,
    # time = sum of hours since the previous row of the same stay (1 h for the first).
    # Without stay information (`stay` empty) the series is treated as one stay.
    uo = sorted(p.urine, key=lambda m: m.observed)
    prev: Optional[Measurement] = None
    gaps: list[float] = []
    for m in uo:
        same = prev is not None and prev.stay == m.stay
        gaps.append((m.observed - prev.observed).total_seconds() / 3600 if same else 1.0)
        prev = m
    uo_times = [m.observed for m in uo]
    for idx, u in enumerate(uo):
        o = ObsResult(id=u.id, patient=p.patient, model=URINE, observed=u.observed,
                      available=u.available, value=u.value,
                      in_admission=p.in_admission(u.observed) and not excluded)
        if excluded:
            o.missing = ["chronicDialysis"]
            out.append(o)
            continue
        if not o.in_admission:
            o.note = "outside admission"
            out.append(o)
            continue
        weight = _weight_at(u.observed, p)
        o.weight = weight
        rates: dict[int, Optional[float]] = {}
        tms: dict[int, float] = {}
        sums: dict[int, float] = {}
        for W in (6, 12, 24):
            lo = u.observed - timedelta(hours=W)
            rows = [k for k in range(bisect.bisect_left(uo_times, lo), idx + 1)
                    if uo[k].stay == u.stay]
            s = sum(uo[k].value for k in rows)
            tm = sum(gaps[k] for k in rows)
            tms[W] = tm
            sums[W] = s
            rates[W] = s / weight / tm if (weight and tm > 0) else None
        if weight:
            o.hourly_rate = u.value / weight
        if rates[6] is None:
            o.missing = ["weight"] if not weight else ["uo6h"]
        elif p.admitted is not None and u.observed <= p.admitted + timedelta(hours=6):
            o.stage, o.basis = 0, "first 6h of stay -> 0"
        elif tms[24] >= 24 and kdigo.lt(rates[24], 0.3):
            o.stage, o.basis = 3, "uo24h<0.3"
        elif tms[12] >= 12 and sums[12] <= settings.anuria_ml12 + kdigo.EPS:
            o.stage, o.basis = 3, "anuria12h"
        elif tms[12] >= 12 and kdigo.lt(rates[12], 0.5):
            o.stage, o.basis = 2, "uo12h<0.5"
        elif tms[6] >= 6 and kdigo.lt(rates[6], 0.5):
            o.stage, o.basis = 1, "uo6h<0.5"
        else:
            o.stage = 0
        if o.stage is not None:
            o.criteria = {kdigo.UO: o.stage}
        if tms[6] >= 6:
            o.rate6 = rates[6]
        _recognized_at_observation(o)
        out.append(o)

    for r in p.rrt:
        if r.started is None:
            continue
        o = ObsResult(id=r.id, patient=p.patient, model=RRT_MODEL, observed=r.started,
                      available=r.start_available or r.started,
                      in_admission=p.in_admission(r.started) and not excluded)
        if excluded:
            o.missing = ["chronicDialysis"]
        elif o.in_admission:
            o.stage, o.basis, o.criteria = 3, "rrt", {kdigo.RRT: 3}
        _recognized_at_observation(o)
        out.append(o)
    return out


def _recognized_at_observation(o: ObsResult) -> None:
    if o.stage is not None:
        for k in range(o.stage + 1):
            o.recognized[k] = o.observed
