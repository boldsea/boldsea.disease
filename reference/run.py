"""Run a variant over all patients and write CSV."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path

import pandas as pd

from . import prospective, retrospective
from .episodes import Episode, build_episodes
from .kdigo import ObsResult, Settings
from .stream import PatientData, fmt_time

VARIANTS = {"prospective": prospective, "retrospective": retrospective}


@dataclass
class PatientResult:
    patient: PatientData
    observations: list[ObsResult]
    episodes: list[Episode] = field(default_factory=list)


def run_patient(p: PatientData, variant: str = "prospective", policy: str = "min7d",
                hold_hours: float = 48, anuria_ml12: float = 0.0) -> PatientResult:
    settings = Settings(anuria_ml12=anuria_ml12, hold_hours=hold_hours)
    mod = VARIANTS[variant]
    obs = mod.evaluate_patient(p, policy, settings)
    # D10.3 (fixed episode baseline) — prospective only;
    # the retrospective variant keeps the rolling stages of mimic-code
    restage = prospective.make_restager(p, policy) if variant == "prospective" else None
    eps = [] if p.chronic_dialysis else build_episodes(
        p.patient, obs, p.rrt, settings=settings, restage=restage,
        admitted=p.admitted, discharged=p.discharged)
    return PatientResult(patient=p, observations=obs, episodes=eps)


def run_all(patients: dict[str, PatientData], **kw) -> list[PatientResult]:
    return [run_patient(p, **kw) for _, p in sorted(patients.items())]


def _num(x):
    return "" if x is None else round(x, 6)


def tables(results: list[PatientResult]) -> dict[str, pd.DataFrame]:
    obs_rows, ep_rows, tr_rows, mem_rows, pat_rows = [], [], [], [], []
    for res in results:
        p = res.patient
        for o in sorted(res.observations, key=lambda o: (o.observed, o.model, o.id)):
            obs_rows.append({
                "id": o.id, "patient": o.patient, "model": o.model,
                "observedAt": fmt_time(o.observed), "availableAt": fmt_time(o.available),
                "value": _num(o.value),
                "stage": "" if o.stage is None else o.stage,
                "assessable": o.assessable,
                "missing": ";".join(o.missing),
                "baseline": _num(o.baseline), "baselineMethod": o.baseline_method,
                "basis": o.basis, "criteria": o.criteria_str, "recognizedAt": fmt_time(o.recognized_at),
                "weight": _num(o.weight), "inAdmission": o.in_admission, "note": o.note,
            })
        for ep in res.episodes:
            onset_rec = ep.transitions[0].recognized if ep.transitions else None
            ep_rows.append({
                "patient": ep.patient, "episode": ep.number,
                "onsetNotBefore": fmt_time(ep.onset_not_before),
                "onsetAt": fmt_time(ep.onset), "maxStage": ep.max_stage,
                "resolvedAt": fmt_time(ep.resolved), "endStatus": ep.end_status,
                "onsetPossiblyBeforeAdmission": ep.onset_before_admission,
                "previousEpisode": "" if ep.previous is None else ep.previous,
                "hoursSincePrevious": _num(ep.hours_since_previous),
                "onsetRecognizedAt": fmt_time(onset_rec), "onsetId": ep.onset_id,
                "baseline": _num(ep.baseline), "resolvedId": ep.resolved_id,
                "resolutionConfirmedAt": fmt_time(ep.resolution_confirmed),
            })
            for tr in ep.transitions:
                tr_rows.append({
                    "patient": ep.patient, "episode": ep.number, "stage": tr.stage,
                    "stageObservedAt": fmt_time(tr.observed),
                    "recognizedAt": fmt_time(tr.recognized),
                    "criteria": ";".join(tr.criteria), "fromStage": tr.from_stage, "observationId": tr.observation_id,
                    "recognizedById": tr.recognized_by,
                })
            for o in ep.members:
                mem_rows.append({"patient": ep.patient, "id": o.id, "model": o.model,
                                 "observedAt": fmt_time(o.observed), "episode": ep.number})
        in_adm = [o for o in res.observations if o.in_admission]
        pat_rows.append({
            "patient": p.patient, "admittedAt": fmt_time(p.admitted),
            "dischargedAt": fmt_time(p.discharged),
            "excluded": "chronicDialysis" if p.chronic_dialysis else "",
            "episodes": len(res.episodes),
            "maxStage": max((e.max_stage for e in res.episodes), default=0),
            "anyAssessable": any(o.assessable for o in in_adm),
        })
    cols = {
        "observations": ["id", "patient", "model", "observedAt", "availableAt", "value", "stage",
                         "assessable", "missing", "baseline", "baselineMethod", "basis", "criteria",
                         "recognizedAt", "weight", "inAdmission", "note"],
        "episodes": ["patient", "episode", "onsetNotBefore", "onsetAt", "maxStage", "resolvedAt",
                     "endStatus", "onsetPossiblyBeforeAdmission", "previousEpisode",
                     "hoursSincePrevious",
                     "onsetRecognizedAt", "onsetId", "baseline", "resolvedId",
                     "resolutionConfirmedAt"],
        "transitions": ["patient", "episode", "stage", "stageObservedAt", "recognizedAt",
                        "criteria",
                        "fromStage", "observationId", "recognizedById"],
        "members": ["patient", "id", "model", "observedAt", "episode"],
        "patients": ["patient", "admittedAt", "dischargedAt", "excluded", "episodes", "maxStage",
                     "anyAssessable"],
    }
    rows = {"observations": obs_rows, "episodes": ep_rows, "transitions": tr_rows,
            "members": mem_rows, "patients": pat_rows}
    return {k: pd.DataFrame(rows[k], columns=cols[k]) for k in cols}


def write_tables(dfs: dict[str, pd.DataFrame], out: str | Path) -> None:
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for name, df in dfs.items():
        df.to_csv(out / f"{name}.csv", index=False)


def snapshot_records(records: list[dict], t) -> list[dict]:
    """Records available by time t (patient records — always): to check
    what would be inferred prospectively at that moment."""
    from .stream import PATIENT, fmt_time as _f
    ts = _f(t)
    return [r for r in records if r.get("model") == PATIENT or r.get("availableAt", "") <= ts]
