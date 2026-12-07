"""Reading the canonical JSONL stream into per-patient structures."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Iterable, Optional

TIME_FMT = "%Y-%m-%dT%H:%M:%S.%fZ"

CREATININE = "Model Creatinine"
URINE = "Model UrineOutput"
WEIGHT = "Model Weight"
RRT_MODEL = "Model RRT"
NEPHROTOXIC = "Model Nephrotoxic"
PATIENT = "Model Patient"
DIAGNOSIS = "Model Diagnosis"

# Imputed baseline (KDIGO 2.1.2): back-calculation of MDRD (IDMS, 175) at GFR 75, without the race coefficient,
# only without a CKD code — N18 (ICD-10) / 585 (ICD-9) — and without pre-admission creatinine. Before AKI v2.15 the value
# came ready in the stream (the adapter computed it); now the reference computes it itself, independently of the model.
MDRD_EGFR = 75.0
MDRD_K = 175.0
MDRD_SCR_EXP = -1.154
MDRD_AGE_EXP = -0.203
MDRD_FEMALE = 0.742
CKD_PREFIX = {"10": "N18", "9": "585"}


def parse_time(s: Optional[str]) -> Optional[datetime]:
    if s is None or s == "":
        return None
    return datetime.strptime(s, TIME_FMT)


def fmt_time(t: Optional[datetime]) -> str:
    if t is None:
        return ""
    return t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z"


@dataclass
class Measurement:
    """Creatinine, hourly urine output or weight."""

    id: str
    model: str
    observed: datetime
    available: datetime
    value: float
    setting: str = ""
    stay: str = ""      # stay (ICU), if known: `stayId` or from `sourceRef`


@dataclass
class Interval:
    """RRT or a nephrotoxic drug: start and (possibly) end."""

    id: str
    model: str
    started: Optional[datetime] = None
    start_available: Optional[datetime] = None
    ended: Optional[datetime] = None
    end_available: Optional[datetime] = None

    def active_overlaps(self, a: datetime, b: datetime) -> bool:
        """Whether it is active at any moment of [a, b] (by observation time)."""
        if self.started is None:
            return False
        end = self.ended if self.ended is not None else datetime.max
        return self.started <= b and end >= a


@dataclass
class PatientData:
    patient: str
    admitted: Optional[datetime] = None
    discharged: Optional[datetime] = None
    age: Optional[float] = None
    sex: str = ""
    diagnoses: list = field(default_factory=list)     # (ICD version, code, observedAt, availableAt)
    chronic_dialysis_flag: bool = False
    creatinine: list[Measurement] = field(default_factory=list)
    urine: list[Measurement] = field(default_factory=list)
    weights: list[Measurement] = field(default_factory=list)
    rrt: list[Interval] = field(default_factory=list)
    nephrotoxic: list[Interval] = field(default_factory=list)

    def in_admission(self, t: datetime) -> bool:
        # Episodes are started only by observations strictly after admission;
        # earlier records are only history for the baseline and the 48 h window.
        if self.admitted is not None and t <= self.admitted:
            return False
        if self.discharged is not None and t > self.discharged:
            return False
        return True

    def ckd_sign(self, T: Optional[datetime] = None) -> bool:
        """CKD sign — code N18 / 585 known by T (T = None — over all data). Like the model's ckdSign."""
        known = lambda a: T is None or a <= T
        return any(known(a) and c.startswith(CKD_PREFIX.get(v, "\0")) for v, c, _, a in self.diagnoses)

    def scr_before_admission(self, T: Optional[datetime] = None) -> bool:
        """Pre-admission creatinine known by T. Like the model's scrBeforeAdmission."""
        known = lambda a: T is None or a <= T
        return self.admitted is not None and any(m.observed < self.admitted and known(m.available) for m in self.creatinine)

    def imputed_at(self, T: Optional[datetime] = None) -> Optional[float]:
        """Imputed baseline known by T (T = None — over all data)."""
        if self.age is None or self.age <= 0 or self.sex not in ("F", "M") or self.ckd_sign(T) or self.scr_before_admission(T):
            return None
        k = MDRD_K * self.age ** MDRD_AGE_EXP * (MDRD_FEMALE if self.sex == "F" else 1.0)
        return (MDRD_EGFR / k) ** (1 / MDRD_SCR_EXP)

    @property
    def imputed(self) -> Optional[float]:
        return self.imputed_at(None)

    @property
    def chronic_dialysis(self) -> bool:
        """Chronic dialysis: a patient flag or RRT started before admission."""
        if self.chronic_dialysis_flag:
            return True
        if self.admitted is None:
            return False
        return any(r.started is not None and r.started < self.admitted for r in self.rrt)


_STAY_RE = re.compile(r":outputevents:(\d+):")


def stay_of(r: dict) -> str:
    """Stay of a record: the `stayId` field, otherwise stay_id from the MIMIC adapter's `sourceRef`
    (`mimic:outputevents:<stay_id>:...`), otherwise empty (one continuous stay)."""
    if r.get("stayId") not in (None, ""):
        return str(r["stayId"])
    m = _STAY_RE.search(str(r.get("sourceRef", "")))
    return m.group(1) if m else ""


def read_records(path: str | Path) -> Iterable[dict]:
    with open(path, encoding="utf-8") as fh:
        for n, line in enumerate(fh, 1):
            line = line.strip()
            if not line:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError as e:  # pragma: no cover - diagnostics
                raise ValueError(f"{path}:{n}: not JSON: {e}") from e


def load_records(records: Iterable[dict]) -> dict[str, PatientData]:
    """Groups records by patient. A repeated `id` of a measurement is a correction
    (the last value is taken, the first availability); for intervals a repeat
    adds the end."""
    patients: dict[str, PatientData] = {}
    meas_index: dict[tuple[str, str], Measurement] = {}
    int_index: dict[tuple[str, str], Interval] = {}

    def pat(pid: str) -> PatientData:
        if pid not in patients:
            patients[pid] = PatientData(patient=pid)
        return patients[pid]

    for r in records:
        model = r.get("model")
        p = pat(r["patient"])
        if model == PATIENT:
            p.admitted = parse_time(r.get("admittedAt")) or p.admitted
            p.discharged = parse_time(r.get("dischargedAt")) or p.discharged
            if r.get("age") is not None:
                p.age = float(r["age"])
            if r.get("sex"):
                p.sex = str(r["sex"])
            if r.get("chronicDialysis"):
                p.chronic_dialysis_flag = True
        elif model == DIAGNOSIS:
            p.diagnoses.append((str(r["icdVersion"]), str(r["code"]), parse_time(r["observedAt"]), parse_time(r["availableAt"])))
        elif model in (CREATININE, URINE, WEIGHT):
            key = (p.patient, r["id"])
            if key in meas_index:
                m = meas_index[key]
                if "value" in r:
                    m.value = float(r["value"])
                if r.get("observedAt"):
                    m.observed = parse_time(r["observedAt"])
                continue
            m = Measurement(
                id=r["id"],
                model=model,
                observed=parse_time(r["observedAt"]),
                available=parse_time(r["availableAt"]),
                value=float(r["value"]),
                setting=r.get("setting", ""),
                stay=stay_of(r),
            )
            meas_index[key] = m
            {CREATININE: p.creatinine, URINE: p.urine, WEIGHT: p.weights}[model].append(m)
        elif model in (RRT_MODEL, NEPHROTOXIC):
            key = (p.patient, r["id"])
            iv = int_index.get(key)
            if iv is None:
                iv = Interval(id=r["id"], model=model)
                int_index[key] = iv
                (p.rrt if model == RRT_MODEL else p.nephrotoxic).append(iv)
            avail = parse_time(r.get("availableAt"))
            if r.get("startedAt"):
                iv.started = parse_time(r["startedAt"])
                iv.start_available = avail
            if r.get("endedAt"):
                iv.ended = parse_time(r["endedAt"])
                iv.end_available = avail
        # the reference does not use other models

    for p in patients.values():
        p.creatinine.sort(key=lambda m: (m.observed, m.available))
        p.urine.sort(key=lambda m: (m.observed, m.available))
        p.weights.sort(key=lambda m: (m.observed, m.available))
    return patients


def load_stream(path: str | Path) -> dict[str, PatientData]:
    return load_records(read_records(path))


HOUR = timedelta(hours=1)
