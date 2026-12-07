"""KDIGO 2012 threshold rules and the common per-observation result record."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional

# Threshold comparisons use a tolerance: stream values are decimal,
# and 1.4 − 1.1 in binary arithmetic gives 0.2999… .
EPS = 1e-9

RISE_48H = 0.3          # mg/dL over 48 h
RATIO_1 = 1.5
RATIO_2 = 2.0
RATIO_3 = 3.0
SCR_ABS_3 = 4.0         # mg/dL
UO_THR_12 = 0.5         # mL/kg/h, stages 1 and 2
UO_THR_3 = 0.3          # mL/kg/h over 24 h, stage 3

# Stage criteria (Ss2): several may hold at once
SCR_ABSOLUTE = "scrAbsolute"   # rise of 0.3 mg/dL over 48 h (and ≥ 4.0 with such a rise)
SCR_RATIO = "scrRatio"         # ratio to baseline (and ≥ 4.0 at ≥ 1.5 ×)
UO = "uo"
RRT = "rrt"
CRITERIA_ORDER = (SCR_ABSOLUTE, SCR_RATIO, UO, RRT)


@dataclass
class Settings:
    """Definition parameters that can be changed for sensitivity analysis."""

    anuria_ml12: float = 0.0     # anuria: urine output sum over 12 h ≤ threshold (default exactly 0)
    hold_hours: float = 48.0     # hold for episode end


def ge(a: float, b: float) -> bool:
    return a >= b - EPS


def lt(a: float, b: float) -> bool:
    return a < b - EPS


def creatinine_criteria(value: float, baseline: Optional[float], min48: Optional[float]
                        ) -> Optional[dict[str, int]]:
    """Stage by each creatinine criterion. None — not assessable
    (neither a baseline nor a value within 48 h)."""
    if baseline is None and min48 is None:
        return None
    ratio = (lambda k: baseline is not None and ge(value, k * baseline))
    rise = min48 is not None and ge(value - min48, RISE_48H)
    high = ge(value, SCR_ABS_3)
    s_abs = 3 if (rise and high) else 1 if rise else 0
    s_rat = (3 if ratio(RATIO_3) or (high and ratio(RATIO_1)) else
             2 if ratio(RATIO_2) else 1 if ratio(RATIO_1) else 0)
    return {SCR_ABSOLUTE: s_abs, SCR_RATIO: s_rat}


def creatinine_basis(value: float, baseline: Optional[float], min48: Optional[float],
                     stage: int) -> str:
    ratio = (lambda k: baseline is not None and ge(value, k * baseline))
    rise = min48 is not None and ge(value - min48, RISE_48H)
    if stage == 3:
        return "ratio>=3.0" if ratio(RATIO_3) else "scr>=4.0&acute"
    if stage == 2:
        return "ratio>=2.0"
    if stage == 1:
        return "rise>=0.3/48h" if rise else "ratio>=1.5"
    return ""


def creatinine_stage(value: float, baseline: Optional[float], min48: Optional[float]
                     ) -> tuple[Optional[int], str]:
    """Creatinine stage (brief definitions). None — not assessable."""
    crit = creatinine_criteria(value, baseline, min48)
    if crit is None:
        return None, ""
    s = max(crit.values())
    return s, creatinine_basis(value, baseline, min48, s)


def urine_stage(rate6: Optional[float], rate12: Optional[float], rate24: Optional[float],
                anuria12: bool) -> tuple[Optional[int], str]:
    """Urine output stage from means over fully filled windows."""
    if rate6 is None:
        return None, ""
    if rate24 is not None and lt(rate24, UO_THR_3):
        return 3, "uo24h<0.3"
    if rate12 is not None and anuria12:
        return 3, "anuria12h"
    if rate12 is not None and lt(rate12, UO_THR_12):
        return 2, "uo12h<0.5"
    if lt(rate6, UO_THR_12):
        return 1, "uo6h<0.5"
    return 0, ""


def reverted(value: float, baseline: float) -> bool:
    """Ss7.2: stage 1 criteria relative to the episode baseline are not met."""
    return lt(value, RATIO_1 * baseline) and lt(value, baseline + RISE_48H)


def criteria_reaching(crit: dict[str, int], k: int) -> list[str]:
    return [c for c in CRITERIA_ORDER if crit.get(c, 0) >= k]


@dataclass
class ObsResult:
    """Assessment of one observation (creatinine, urine output hour, RRT start)."""

    id: str
    patient: str
    model: str
    observed: datetime
    available: datetime
    value: Optional[float] = None
    stage: Optional[int] = None
    missing: list[str] = field(default_factory=list)
    baseline: Optional[float] = None
    baseline_method: str = ""
    basis: str = ""
    criteria: dict[str, int] = field(default_factory=dict)   # criterion → its stage
    # earliest availability time at which the observation stage is ≥ k
    recognized: dict[int, datetime] = field(default_factory=dict)
    hourly_rate: Optional[float] = None   # urine output only
    rate6: Optional[float] = None
    weight: Optional[float] = None
    in_admission: bool = True
    on_rrt: bool = False                  # creatinine taken during active RRT
    pre_normal: Optional[bool] = None     # pre-admission creatinine: whether it is "normal"
    note: str = ""

    @property
    def assessable(self) -> bool:
        return self.stage is not None

    @property
    def recognized_at(self) -> Optional[datetime]:
        if self.stage is None:
            return None
        return self.recognized.get(self.stage)

    @property
    def criteria_str(self) -> str:
        if not self.stage:
            return ""
        return ";".join(criteria_reaching(self.criteria, self.stage))
