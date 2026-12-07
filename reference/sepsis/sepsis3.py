"""Suspected infection and Sepsis-3 following mimic-code conventions (`suspicion_of_infection`, `sepsis3`, 303d26c).

Suspicion — for each antibiotic: a culture within 72 h before it (the earliest is taken) or within 24 h after.
Suspicion time — the time of the "before" culture, otherwise the antibiotic time. A date-only culture is compared by day.
Sepsis-3 per stay: the first (by suspicion time) suspicion with an antibiotic started in the stay that
has an hour with SOFA ≥ 2 in [suspicion − 48 h, suspicion + 24 h]; baseline SOFA is taken as 0.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Optional

from .records import Patient, Rec
from .sofa import COMPONENTS, Hour, Stay, score_stay, stays

DAY = timedelta(days=1)


@dataclass
class Suspicion:
    abx: Rec
    abx_order: int
    stay: str                       # stay in which the antibiotic was started ('' — outside the ICU)
    culture: Optional[Rec]          # culture of the pair: "before" (72 h), otherwise "after" (24 h)
    culture_before: bool
    time: Optional[datetime]        # None — no suspicion

    @property
    def suspected(self) -> bool:
        return self.culture is not None


@dataclass
class Sepsis:
    stay: str
    suspicion: Suspicion
    hour: Hour

    @property
    def basis(self) -> dict[str, tuple[str, ...]]:
        return {k: self.hour.day[k].basis for k in COMPONENTS}


def _date(t: datetime) -> datetime:
    return t.replace(hour=0, minute=0, second=0, microsecond=0)


def _cx_key(c: Rec):
    # ORDER BY chartdate NULLS FIRST, charttime (NULLS LAST), positiveculture DESC, micro_specimen_id
    date_only = c.flag == "dateOnly"
    msid = int(c.source.rsplit(":", 1)[-1]) if c.source else 0
    return (_date(c.t), date_only, c.t, 0 if c.result == "positive" else 1, msid)


def suspicions(p: Patient, sts: list[Stay]) -> list[Suspicion]:
    cx = p.of("Model Culture")
    abx = sorted(p.of("Model Antibiotic"), key=lambda r: (r.t, r.ended or datetime.max, r.drug))
    out = []
    for i, a in enumerate(abx):
        st = next((s.stay for s in sts if s.intime <= a.t < (s.outtime or datetime.max)), "")
        ad = _date(a.t)
        before = [c for c in cx if (c.flag != "dateOnly" and c.t < a.t <= c.t + timedelta(hours=72))
                  or (c.flag == "dateOnly" and _date(c.t) <= ad <= _date(c.t) + 3 * DAY)]
        after = [c for c in cx if (c.flag != "dateOnly" and c.t - timedelta(hours=24) <= a.t < c.t)
                 or (c.flag == "dateOnly" and _date(c.t) - DAY <= ad <= _date(c.t))]
        b = min(before, key=_cx_key, default=None)
        n = min(after, key=_cx_key, default=None)
        c = b or n
        out.append(Suspicion(a, i + 1, st, c, b is not None, None if c is None else (b.t if b else a.t)))
    return out


def sepsis(p: Patient, until: Optional[datetime] = None) -> tuple[list[Suspicion], dict[str, list[Hour]], dict[str, Sepsis]]:
    sts = stays(p)
    sus = suspicions(p, sts)
    sofa, found = {}, {}
    for s in sts:
        _, sofa[s.stay], f = _sepsis_one(p, s, [x for x in sus if x.suspected and x.stay == s.stay], until)
        if f:
            found[s.stay] = f
    return sus, sofa, found


@dataclass
class Course:
    """Prospective run per stay: what was known at each data arrival time."""

    stay: str
    recognized_at: Optional[datetime] = None        # first moment when sepsis is inferred from what is known
    first: Optional[Sepsis] = None                  # inference at that moment
    revisions: list[tuple[datetime, Optional[datetime], Optional[datetime]]] = field(default_factory=list)
    # (time, suspicion time, sofa_time) at each inference change


def prospective(p: Patient, final: dict[str, Sepsis]) -> dict[str, Course]:
    """As-of-t view by recomputation from scratch at each data arrival time of the stay
    (from stay start − 72 h to its end + 72 h). Computed for stays with a suspicion
    with an antibiotic in the stay; recomputation is skipped before the first suspicion."""
    sts = stays(p)
    sus_final = suspicions(p, sts)
    out = {}
    for s in sts:
        if not any(x.suspected and x.stay == s.stay for x in sus_final):
            continue
        c = Course(s.stay)
        lo = s.intime - timedelta(hours=72)
        hi = (s.outtime or s.intime) + timedelta(hours=72)
        last = ("none",)
        for t in p.times():
            if t < lo or t > hi:
                continue
            k = p.known(t)
            sus = [x for x in suspicions(k, stays(k)) if x.suspected and x.stay == s.stay]
            if not sus:
                continue
            ss = [z for z in stays(k) if z.stay == s.stay]
            if not ss:
                continue
            _, _, f = _sepsis_one(k, ss[0], sus, t)
            cur = (f.suspicion.time, f.hour.end) if f else (None, None)
            if cur != last:
                c.revisions.append((t, *cur))
                last = cur
            if f and c.recognized_at is None:
                c.recognized_at, c.first = t, f
        out[s.stay] = c
    return out


def _sepsis_one(p: Patient, s: Stay, sus: list[Suspicion], until: datetime):
    hours = score_stay(p, s, until)
    return sus, hours, choose(s, sus, hours)


def choose(s: Stay, sus: list[Suspicion], hours: list[Hour]) -> Optional[Sepsis]:
    """Sepsis-3 of a stay: earliest suspicion with an hour of SOFA ≥ 2 in [−48 h, +24 h]."""
    best = None
    for x in sus:
        for h in hours:
            if h.sofa >= 2 and x.time - timedelta(hours=48) <= h.end <= x.time + timedelta(hours=24):
                key = (x.time, x.abx.t, x.culture.t, h.end)
                if best is None or key < best[0]:
                    best = (key, Sepsis(s.stay, x, h))
    return best[1] if best else None
