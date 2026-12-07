"""Reading the v3 stream (adapter/mimic_demo.py --scope all) into per-patient records for Sepsis-3.

A repeated id is an update: fields are merged, the update's `availableAt` is the availability time of those fields
(e.g. an infusion's `endedAt` or a culture result). The as-of-t view is `Patient.known(t)`.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field, replace
from datetime import datetime
from pathlib import Path
from typing import Optional

TIME_FMT = "%Y-%m-%dT%H:%M:%S.%fZ"


def parse_time(s: Optional[str]) -> Optional[datetime]:
    return datetime.strptime(s, TIME_FMT) if s else None


def fmt_time(t: Optional[datetime]) -> str:
    return "" if t is None else t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z"


@dataclass(frozen=True)
class Rec:
    """One stream record after merging updates. `avail` — availability of the record itself,
    `end_avail` — availability of `ended` (interval end), `result_avail` — of the culture result."""

    id: str
    model: str
    avail: datetime
    t: Optional[datetime] = None            # observedAt, for intervals — startedAt
    ended: Optional[datetime] = None
    end_avail: Optional[datetime] = None
    value: Optional[float] = None
    drug: str = ""
    route: str = ""
    flag: str = ""
    specimen: str = ""
    unit: str = ""
    setting: str = ""
    result: str = ""
    result_avail: Optional[datetime] = None
    stay: str = ""                          # ICU stay from sourceRef, if present there
    source: str = ""


@dataclass
class Patient:
    patient: str
    admitted: Optional[datetime] = None
    discharged: Optional[datetime] = None
    recs: dict[str, list[Rec]] = field(default_factory=dict)    # model → records by time

    def of(self, model: str) -> list[Rec]:
        return self.recs.get(model, [])

    def known(self, at: datetime) -> "Patient":
        """What was known by `at`: records with avail ≤ at; end and result — if available."""
        out = Patient(self.patient, self.admitted, self.discharged)
        for m, rs in self.recs.items():
            keep = []
            for r in rs:
                if r.avail > at:
                    continue
                if r.end_avail is not None and r.end_avail > at:
                    r = replace(r, ended=None, end_avail=None)
                if r.result_avail is not None and r.result_avail > at:
                    r = replace(r, result="", result_avail=None)
                keep.append(r)
            out.recs[m] = keep
        return out

    def times(self) -> list[datetime]:
        """All moments when something became known."""
        ts = set()
        for rs in self.recs.values():
            for r in rs:
                ts.add(r.avail)
                if r.end_avail:
                    ts.add(r.end_avail)
                if r.result_avail:
                    ts.add(r.result_avail)
        return sorted(ts)


def _stay_of(source: str) -> str:
    # mimic:icustays:<stay>, mimic:chartevents:<stay>:<item>:<time>, mimic:outputevents:<stay>:hourly,
    # mimic:inputevents:<stay>:<order>:<item>, mimic:procedureevents:<stay>:<order>:<item> (ventilation; RRT has no stay)
    p = source.split(":")
    if len(p) >= 3 and p[1] in ("icustays", "chartevents", "outputevents") or (len(p) == 5 and p[1] in ("inputevents", "procedureevents")):
        return p[2]
    return ""


def load(path: str | Path, patients: Optional[set[str]] = None) -> dict[str, Patient]:
    raw: dict[tuple[str, str], list[dict]] = {}
    pts: dict[str, Patient] = {}
    with open(path) as fh:
        for line in fh:
            if not line.strip():
                continue
            r = json.loads(line)
            P = r["patient"]
            if patients and P not in patients:
                continue
            if r["model"] == "Model Patient":
                pts[P] = Patient(P, parse_time(r.get("admittedAt")), parse_time(r.get("dischargedAt")))
                continue
            raw.setdefault((P, r["id"]), []).append(r)
    for (P, rid), parts in raw.items():
        first = parts[0]
        kw: dict = {"id": rid, "model": first["model"], "avail": parse_time(first["availableAt"])}
        kw["t"] = parse_time(first.get("observedAt") or first.get("startedAt"))
        for k in ("drug", "route", "flag", "specimen", "unit", "setting"):
            kw[k] = first.get(k, "") or ""
        if first.get("value") is not None:
            kw["value"] = float(first["value"])
        kw["source"] = first.get("sourceRef", "")
        kw["stay"] = _stay_of(kw["source"])
        for u in parts[1:]:
            if u.get("endedAt"):
                kw["ended"], kw["end_avail"] = parse_time(u["endedAt"]), parse_time(u["availableAt"])
            if u.get("result"):
                kw["result"], kw["result_avail"] = u["result"], parse_time(u["availableAt"])
        if first.get("endedAt"):
            kw["ended"], kw["end_avail"] = parse_time(first["endedAt"]), kw["avail"]
        pts.setdefault(P, Patient(P)).recs.setdefault(kw["model"], []).append(Rec(**kw))
    for p in pts.values():
        for rs in p.recs.values():
            rs.sort(key=lambda r: (r.t or r.avail, r.id))
    return pts
