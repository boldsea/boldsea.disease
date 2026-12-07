"""AKI episodes from observation stages (shared by both variants)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Callable, Optional

from . import kdigo
from .kdigo import ObsResult, Settings
from .stream import CREATININE, RRT_MODEL, URINE, Interval

MODEL_ORDER = {CREATININE: 0, URINE: 1, RRT_MODEL: 2}
MONITORING_GAP = timedelta(hours=6)   # urine output is no longer measured if it is absent for the last 6 h

Restager = Callable[[ObsResult, float, datetime], None]


@dataclass
class Transition:
    stage: int
    from_stage: int
    observed: datetime
    observation_id: str
    criteria: list[str]
    recognized: Optional[datetime]
    recognized_by: str


@dataclass
class Episode:
    patient: str
    number: int
    onset: datetime
    onset_id: str
    onset_not_before: Optional[datetime] = None
    onset_before_admission: bool = False
    baseline: Optional[float] = None
    baseline_id: str = ""
    resolved: Optional[datetime] = None
    resolved_id: str = ""
    resolution_confirmed: Optional[datetime] = None
    end_status: str = "censored"          # resolved | censored | endNotAssessable
    previous: Optional[int] = None
    hours_since_previous: Optional[float] = None
    max_stage: int = 0
    members: list[ObsResult] = field(default_factory=list)
    transitions: list[Transition] = field(default_factory=list)


def _cr_deviating(o: ObsResult, base: Optional[float]) -> bool:
    if o.on_rrt:
        return False                       # values on RRT are not part of the series
    if base is None:
        return o.stage is not None and o.stage >= 1
    # deviation: the return condition relative to the episode baseline is not met
    # OR creatinine itself is positive at its point (rise 0.3 / 48 h or ≥ 1.5 × min7d)
    return (not kdigo.reverted(o.value, base)
            or (o.stage is not None and o.stage >= 1))


def _deviating(o: ObsResult, base: Optional[float]) -> bool:
    if o.model == CREATININE:
        return _cr_deviating(o, base)
    return o.stage is not None and o.stage >= 1


def _candidate(o: ObsResult, base: Optional[float]) -> bool:
    if base is not None:
        return (o.model == CREATININE and not o.on_rrt and o.value is not None
                and not _cr_deviating(o, base))
    # oliguria-only episode: first filled 6 h window with mean ≥ 0.5
    return (o.model == URINE and o.stage == 0 and o.rate6 is not None
            and kdigo.ge(o.rate6, kdigo.UO_THR_12))


def build_episodes(patient: str, observations: list[ObsResult], rrt: list[Interval],
                   settings: Optional[Settings] = None,
                   restage: Optional[Restager] = None,
                   admitted: Optional[datetime] = None,
                   discharged: Optional[datetime] = None) -> list[Episode]:
    settings = settings or Settings()
    hold = timedelta(hours=settings.hold_hours)
    key = (lambda o: (o.observed, MODEL_ORDER.get(o.model, 9), o.id))
    obs = sorted((o for o in observations if o.in_admission), key=key)
    history = sorted((o for o in observations if not o.in_admission and o.model == CREATININE
                      and (admitted is None or o.observed <= admitted)), key=key)
    uo_times = [o.observed for o in obs if o.model == URINE]
    data_end = discharged or (obs[-1].observed if obs else None)

    episodes: list[Episode] = []
    prev: Optional[Episode] = None
    i, n = 0, len(obs)
    while i < n:
        # 1. start: first observation with stage ≥ 1 after the end of the previous episode
        j = i
        while j < n and not (obs[j].stage is not None and obs[j].stage >= 1
                             and (prev is None or obs[j].observed > prev.resolved)):
            j += 1
        if j >= n:
            break
        onset = obs[j]
        ep = Episode(patient=patient, number=len(episodes) + 1, onset=onset.observed,
                     onset_id=onset.id)
        if prev is not None:
            ep.previous = prev.number
            ep.hours_since_previous = (onset.observed - prev.resolved).total_seconds() / 3600

        # 2. end: a "normal" value followed by hold without deviations and without RRT
        base_known: Optional[datetime] = None
        end_idx = None
        for k in range(j, n):
            o = obs[k]
            if (ep.baseline is None and o.model == CREATININE and o.stage is not None
                    and o.stage >= 1 and o.baseline is not None):
                ep.baseline, ep.baseline_id = o.baseline, o.id
                base_known = o.recognized.get(1, o.available)
            if not _candidate(o, ep.baseline):
                continue
            t0, t1 = o.observed, o.observed + hold
            if any(r.active_overlaps(t0, t1) for r in rrt):
                continue
            if any(_deviating(x, ep.baseline) for x in obs[k + 1:] if t0 <= x.observed <= t1):
                continue
            end_idx = k
            ep.resolved, ep.resolved_id = o.observed, o.id
            ep.resolution_confirmed = max(o.available, t1)
            ep.end_status = "resolved"
            break

        last = end_idx if end_idx is not None else n - 1
        ep.members = list(obs[j:last + 1])
        if end_idx is None and ep.baseline is None:
            last_uo = max((t for t in uo_times if t >= onset.observed), default=None)
            if last_uo is None or (data_end is not None and data_end - last_uo > MONITORING_GAP):
                ep.end_status = "endNotAssessable"

        # 3. inside an episode the ratio is to the episode baseline (D10.3)
        if restage is not None and ep.baseline is not None:
            after = False
            for o in ep.members:
                if o.id == ep.baseline_id:
                    after = True
                    continue
                if after and o.model == CREATININE and o.stage is not None:
                    restage(o, ep.baseline, base_known)

        # 4. left bound of the start (D10.5)
        for o in obs[:j]:
            if (o.model == CREATININE and o.stage == 0 and not o.on_rrt
                    and (prev is None or o.observed >= prev.resolved)):
                ep.onset_not_before = o.observed
        if ep.onset_not_before is None and prev is None:
            ep.onset_before_admission = True
            for o in history:
                normal = o.pre_normal is True or (
                    o.pre_normal is None and ep.baseline is not None
                    and kdigo.reverted(o.value, ep.baseline))
                if normal:
                    ep.onset_not_before = o.observed

        # 5. episode stage transitions
        running = 0
        for o in ep.members:
            if o.stage is not None and o.stage > running:
                ep.transitions.append(Transition(stage=o.stage, from_stage=running,
                                                 observed=o.observed, observation_id=o.id,
                                                 criteria=[], recognized=None,
                                                 recognized_by=""))
                running = o.stage
        ep.max_stage = running
        for tr in ep.transitions:
            crit: list[str] = []
            for o in ep.members:
                if o.observed == tr.observed and o.stage is not None and o.stage >= tr.stage:
                    crit += [c for c in kdigo.criteria_reaching(o.criteria, tr.stage)
                             if c not in crit]
            tr.criteria = [c for c in kdigo.CRITERIA_ORDER if c in crit]
            best: Optional[tuple[datetime, str]] = None
            for o in ep.members:
                if o.stage is not None and o.stage >= tr.stage:
                    r = o.recognized.get(tr.stage)
                    if r is not None and (best is None or r < best[0]):
                        best = (r, o.id)
            if best is not None:
                tr.recognized, tr.recognized_by = best
        episodes.append(ep)
        if end_idx is None:
            break
        prev = ep
        i = end_idx + 1
    return episodes
