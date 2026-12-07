"""Prospective variant: at each moment T — only records with availableAt ≤ T,
and only observations made before the one being assessed.

The observation stage in the output is final (when all of the past is available).
For each level k the recognition time is stored: the earliest T at which
the observation stage on the available data would be ≥ k.
"""
from __future__ import annotations

import bisect
from datetime import datetime, timedelta
from statistics import median
from typing import Callable, Optional

from . import kdigo
from .kdigo import ObsResult, Settings
from .stream import CREATININE, RRT_MODEL, URINE, Measurement, PatientData

POLICIES = ("min7d", "withPreAdmission", "withImputed")

D7 = timedelta(days=7)
D365 = timedelta(days=365)
H48 = timedelta(hours=48)
WINDOWS = (6, 12, 24)


# -------------------------------------------------------------------- creatinine

def baseline_for(c: Measurement, past: list[Measurement], p: PatientData, policy: str,
                 T: Optional[datetime] = None) -> tuple[Optional[float], str]:
    """Baseline for observation `c` from past values `past`
    (already filtered by availability and observedAt < c.observed)."""
    if policy not in POLICIES:
        raise ValueError(f"unknown policy {policy!r}; available: {POLICIES}")
    # Order (Ss6, expert decision): 1) min7d if there are values within 7 days;
    # 2) median of outpatient values 7–365 days before admission; 3) imputed (withImputed).
    w7 = [m.value for m in past if c.observed - D7 <= m.observed]
    if w7:
        return min(w7), "min7d"
    if policy in ("withPreAdmission", "withImputed") and p.admitted is not None:
        lo, hi = p.admitted - D365, p.admitted - D7
        pre = [m.value for m in past if m.setting == "outpatient" and lo <= m.observed <= hi]
        if pre:
            return median(pre), "preAdmission"
    if policy == "withImputed":
        imp = p.imputed_at(T)       # CKD sign — only as known by T (codes arrive at discharge)
        if imp is not None:
            return imp, "imputed"
    return None, ""


def _past(c: Measurement, p: PatientData, T: datetime) -> list[Measurement]:
    return [m for m in p.creatinine if m.observed < c.observed and m.available <= T]


def _min48(c: Measurement, past: list[Measurement]) -> Optional[float]:
    w48 = [m.value for m in past if c.observed - H48 <= m.observed]
    return min(w48) if w48 else None


def eval_creatinine(c: Measurement, p: PatientData, policy: str, T: datetime):
    past = _past(c, p, T)
    min48 = _min48(c, past)
    baseline, method = baseline_for(c, past, p, policy, T)
    crit = kdigo.creatinine_criteria(c.value, baseline, min48)
    if crit is None:
        return None, "", baseline, method, ["baseline", "creatinine48h"], {}
    stage = max(crit.values())
    return (stage, kdigo.creatinine_basis(c.value, baseline, min48, stage), baseline, method,
            [], crit)


# ------------------------------------------------------------------- urine output

def pick_weight(t: datetime, weights: list[Measurement]) -> Optional[float]:
    """Last weight with observedAt ≤ t, otherwise the first known one."""
    if not weights:
        return None
    prior = [w for w in weights if w.observed <= t]
    if prior:
        return max(prior, key=lambda w: (w.observed, w.available)).value
    return min(weights, key=lambda w: (w.observed, w.available)).value


def eval_urine(u: Measurement, window: list[Measurement], weights: list[Measurement],
               T: datetime, settings: Settings):
    """`window` — hourly values with observedAt in (u − 24 h, u]."""
    w_avail = [w for w in weights if w.available <= T]
    weight = pick_weight(u.observed, w_avail)
    vals: dict[datetime, float] = {}
    for m in window:
        if m.available <= T:
            vals[m.observed] = m.value
    missing: list[str] = []
    if weight is None or weight <= 0:
        missing.append("weight")
    rates: dict[int, Optional[float]] = {}
    sums: dict[int, Optional[float]] = {}
    for W in WINDOWS:
        lo = u.observed - timedelta(hours=W)
        inwin = [v for t, v in vals.items() if lo < t <= u.observed]
        if len(inwin) >= W:
            sums[W] = sum(inwin)
            rates[W] = sums[W] / (weight * W) if weight else None
        else:
            sums[W] = rates[W] = None
    if sums[6] is None:
        missing.append("uo6h")
    if missing:
        return None, "", weight, missing, None
    anuria = sums[12] is not None and sums[12] <= settings.anuria_ml12 + kdigo.EPS
    stage, basis = kdigo.urine_stage(rates[6], rates[12], rates[24], anuria12=anuria)
    return stage, basis, weight, [], rates[6]


# ----------------------------------------------------------------- recognition

def _recognize(o: ObsResult, times: list[datetime],
               evaluate: Callable[[datetime], Optional[int]]) -> None:
    o.recognized = {}
    for T in times:
        s = evaluate(T)
        if s is None:
            continue
        for k in range(0, s + 1):
            o.recognized.setdefault(k, T)


def evaluate_patient(p: PatientData, policy: str = "min7d",
                     settings: Optional[Settings] = None) -> list[ObsResult]:
    settings = settings or Settings()
    out: list[ObsResult] = []
    excluded = p.chronic_dialysis

    def on_rrt(t: datetime) -> bool:
        return any(r.active_overlaps(t, t) for r in p.rrt)

    for c in p.creatinine:
        o = ObsResult(id=c.id, patient=p.patient, model=CREATININE, observed=c.observed,
                      available=c.available, value=c.value,
                      in_admission=p.in_admission(c.observed) and not excluded)
        if excluded:
            o.missing = ["chronicDialysis"]
            out.append(o)
            continue
        # "all of the past" includes diagnoses made before the observation (the code arrives at discharge, AKI v2.15)
        final_T = max([c.available] + [m.available for m in p.creatinine if m.observed < c.observed]
                      + [a for _, _, o_, a in p.diagnoses if o_ < c.observed])
        stage, basis, base, method, missing, crit = eval_creatinine(c, p, policy, final_T)
        if not o.in_admission:
            # history: no stage is inferred, but it is needed for the left bound of the start (D10.5)
            o.note = "outside admission (history)"
            o.pre_normal = None if stage is None else stage == 0
            out.append(o)
            continue
        o.stage, o.basis, o.baseline, o.baseline_method, o.missing, o.criteria = \
            stage, basis, base, method, missing, crit
        o.on_rrt = on_rrt(c.observed)
        times = sorted({c.available} | {m.available for m in p.creatinine
                                         if m.observed < c.observed and m.available > c.available})
        _recognize(o, times, lambda T, c=c: eval_creatinine(c, p, policy, T)[0])
        out.append(o)

    obs_times = [m.observed for m in p.urine]
    for u in p.urine:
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
        lo = bisect.bisect_right(obs_times, u.observed - timedelta(hours=24))
        hi = bisect.bisect_right(obs_times, u.observed)
        window = p.urine[lo:hi]
        rel = window + p.weights
        final_T = max([u.available] + [m.available for m in rel])
        o.stage, o.basis, o.weight, o.missing, o.rate6 = eval_urine(
            u, window, p.weights, final_T, settings)
        if o.stage is not None:
            o.criteria = {kdigo.UO: o.stage}
        if o.weight:
            o.hourly_rate = u.value / o.weight
        times = sorted({u.available} | {m.available for m in rel if m.available > u.available})
        _recognize(o, times,
                   lambda T, u=u, w=window: eval_urine(u, w, p.weights, T, settings)[0])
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
            for k in range(4):
                o.recognized[k] = o.available
        out.append(o)
    return out


def make_restager(p: PatientData, policy: str):
    """D10.3: inside an episode the ratio is computed against the fixed episode
    baseline (the 48 h rise is still rolling). Until the episode baseline
    is known (`known_at`), recognition uses the rolling one."""
    by_id = {m.id: m for m in p.creatinine}

    def restage(o: ObsResult, ep_base: float, known_at: datetime) -> None:
        c = by_id[o.id]

        def at(T: datetime):
            past = _past(c, p, T)
            if T < known_at:
                return eval_creatinine(c, p, policy, T)
            min48 = _min48(c, past)
            crit = kdigo.creatinine_criteria(c.value, ep_base, min48)
            s = max(crit.values())
            return s, kdigo.creatinine_basis(c.value, ep_base, min48, s), ep_base, \
                "episode", [], crit

        final_T = max([c.available, known_at] + [m.available for m in p.creatinine
                                                  if m.observed < c.observed])
        o.stage, o.basis, o.baseline, o.baseline_method, o.missing, o.criteria = at(final_T)
        times = sorted({c.available, max(known_at, c.available)}
                       | {m.available for m in p.creatinine
                          if m.observed < c.observed and m.available > c.available})
        _recognize(o, times, lambda T: at(T)[0])

    return restage
