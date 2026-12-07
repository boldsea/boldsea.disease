from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path

import pytest

from reference.__main__ import main
from reference.run import run_patient, snapshot_records, tables
from reference.stream import fmt_time, load_records

ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "replayer" / "sample" / "stream.jsonl"
T0 = datetime(2150, 3, 1)
LAG = timedelta(hours=2)


def ts(t: datetime) -> str:
    return fmt_time(t)


def patient(pid, adm=T0 - timedelta(hours=1), dis=T0 + timedelta(days=10), **extra):
    return {"patient": pid, "model": "Model Patient", "admittedAt": ts(adm),
            "dischargedAt": ts(dis), **extra}


def scr(pid, n, t, v, lag=LAG, setting="inpatient"):
    return {"patient": pid, "model": "Model Creatinine", "id": f"scr-{pid}-{n}",
            "observedAt": ts(t), "availableAt": ts(t + lag), "setting": setting, "value": v}


def uo(pid, n, t, v):
    return {"patient": pid, "model": "Model UrineOutput", "id": f"uo-{pid}-{n}",
            "observedAt": ts(t), "availableAt": ts(t), "value": v}


def weight(pid, t, v):
    return {"patient": pid, "model": "Model Weight", "id": f"w-{pid}", "observedAt": ts(t),
            "availableAt": ts(t), "value": v}


def run(records, pid, **kw):
    return run_patient(load_records(records)[pid], **kw)


def obs(res, oid):
    return next(o for o in res.observations if o.id == oid)


# ------------------------------------------- three patients with creatinine 2.0

ADM = T0 + timedelta(days=3)
NOW = ADM + timedelta(days=2)


def three_patients():
    return [
        patient("A", adm=ADM), scr("A", 1, NOW - timedelta(days=5), 1.0), scr("A", 2, NOW, 2.0),
        patient("B", adm=ADM), scr("B", 1, NOW - timedelta(days=30), 1.9, setting="outpatient"),
        scr("B", 2, NOW, 2.0),
        patient("C", adm=ADM), scr("C", 1, NOW, 2.0),
    ]


def test_a_baseline_5_days_ago_stage_2():
    o = obs(run(three_patients(), "A"), "scr-A-2")
    assert o.stage == 2
    assert o.baseline == 1.0 and o.baseline_method == "min7d"


def test_b_outpatient_30_days_depends_on_policy():
    o = obs(run(three_patients(), "B", policy="min7d"), "scr-B-2")
    assert o.stage is None and not o.assessable
    assert set(o.missing) == {"baseline", "creatinine48h"}
    o = obs(run(three_patients(), "B", policy="withPreAdmission"), "scr-B-2")
    assert o.stage == 0
    assert o.baseline == 1.9 and o.baseline_method == "preAdmission"


def test_c_no_history_not_assessable():
    for policy in ("min7d", "withPreAdmission", "withImputed"):
        res = run(three_patients(), "C", policy=policy)
        o = obs(res, "scr-C-1")
        assert o.stage is None
        assert set(o.missing) == {"baseline", "creatinine48h"}
        assert res.episodes == []


def test_with_imputed_baseline():
    # AKI v2.15: the reference computes the imputed baseline itself — MDRD at GFR 75; woman aged 60 → 0.784 mg/dL
    recs = [patient("C", adm=ADM, age=60, sex="F"), scr("C", 1, NOW, 2.0)]
    o = obs(run(recs, "C", policy="withImputed"), "scr-C-1")
    assert o.stage == 2 and o.baseline_method == "imputed" and abs(o.baseline - 0.7837) < 1e-3


def test_imputed_baseline_withdrawn_by_ckd_code_at_discharge():
    # the N18 code of this admission arrives at discharge: before it the imputed baseline exists, over all data it does not
    dis = NOW + timedelta(days=3)
    dx = {"patient": "D", "model": "Model Diagnosis", "id": "dx-D-1", "observedAt": ts(ADM), "availableAt": ts(dis),
          "icdVersion": "10", "code": "N184"}
    recs = [patient("D", adm=ADM, dis=dis, age=60, sex="F"), scr("D", 1, NOW, 2.0), dx]
    p = load_records(recs)["D"]
    assert p.imputed_at(NOW + timedelta(hours=1)) is not None and p.imputed is None
    o = obs(run(recs, "D", policy="withImputed"), "scr-D-1")
    assert o.stage is None
    o2 = obs(run([r for r in recs if r is not dx], "D", policy="withImputed"), "scr-D-1")
    assert o2.stage == 2


def test_scr_before_admission_is_not_ckd_sign_but_blocks_imputed():
    # pre-admission creatinine is not a CKD sign (ckdSign), but the imputed baseline does not apply with it (V.3)
    recs = [patient("H", adm=ADM, age=60, sex="F"), scr("H", 0, ADM - timedelta(days=400), 1.0, setting="outpatient")]
    p = load_records(recs)["H"]
    assert p.ckd_sign() is False and p.scr_before_admission() is True and p.imputed is None


# ----------------------------------------------------- late result and recognition

def late_records():
    return [
        patient("L"),
        scr("L", 1, T0, 1.0),
        scr("L", 2, T0 + timedelta(hours=24), 1.0),
        scr("L", 3, T0 + timedelta(hours=40), 1.5, lag=timedelta(hours=30)),  # late
        scr("L", 4, T0 + timedelta(hours=48), 1.4),
    ]


def test_late_result_shifts_onset_and_recognition_is_later():
    recs = late_records()
    final = run(recs, "L")
    assert len(final.episodes) == 1
    ep = final.episodes[0]
    assert ep.onset == T0 + timedelta(hours=40)            # start — the late result
    assert ep.onset_not_before == T0 + timedelta(hours=24)
    tr = ep.transitions[0]
    assert tr.stage == 1 and tr.observed == T0 + timedelta(hours=40)
    # recognized by scr-4 (available at 50 h), before the late one arrived (70 h)
    assert tr.recognized == T0 + timedelta(hours=50)
    assert tr.recognized > tr.observed
    late = obs(final, "scr-L-3")
    assert late.recognized_at == T0 + timedelta(hours=70) > late.observed

    # what was known before the late result arrived: start is later
    before = run(snapshot_records(recs, T0 + timedelta(hours=60)), "L")
    assert before.episodes[0].onset == T0 + timedelta(hours=48)


def test_recognition_waits_for_late_prior_value():
    # the rise is visible only when the past value is available
    recs = [patient("R"), scr("R", 1, T0, 1.0, lag=timedelta(hours=30)),
            scr("R", 2, T0 + timedelta(hours=12), 1.4)]
    o = obs(run(recs, "R"), "scr-R-2")
    assert o.stage == 1
    assert o.recognized[0] == T0 + timedelta(hours=30)
    assert o.recognized_at == T0 + timedelta(hours=30)


def test_float_threshold_tolerance():
    recs = [patient("F"), scr("F", 1, T0, 1.1), scr("F", 2, T0 + timedelta(hours=12), 1.4)]
    assert obs(run(recs, "F"), "scr-F-2").stage == 1


# --------------------------------------------------- recurrence and oliguria

def test_relapse_after_resolution_gives_second_episode():
    d = timedelta(days=1)
    vals = [1.0, 1.0, 1.6, 1.1, 1.0, 1.0, 1.7, 1.0, 1.0, 1.0]
    recs = [patient("Q", dis=T0 + 12 * d)] + [scr("Q", i, T0 + i * d, v) for i, v in enumerate(vals)]
    res = run(recs, "Q")
    assert len(res.episodes) == 2
    e1, e2 = res.episodes
    assert e1.onset == T0 + 2 * d and e1.resolved == T0 + 3 * d and e1.max_stage == 1
    assert e2.onset == T0 + 6 * d and e2.onset > e1.resolved
    assert e2.onset_not_before == T0 + 5 * d
    assert e2.resolved == T0 + 7 * d
    dfs = tables([res])
    assert dfs["members"].groupby("episode").size().to_dict() == {1: 2, 2: 2}


def test_no_resolution_while_deviation_within_48h():
    d = timedelta(hours=12)
    vals = [1.0, 1.0, 1.6, 1.1, 1.4, 1.1, 1.0, 1.0, 1.0, 1.0]
    recs = [patient("D")] + [scr("D", i, T0 + i * d, v) for i, v in enumerate(vals)]
    res = run(recs, "D")
    assert len(res.episodes) == 1
    assert res.episodes[0].resolved == T0 + 5 * d   # 1.4 > 1.25 → the first candidate does not qualify


def oliguria_records(with_weight=True):
    recs = [patient("O"), scr("O", 1, T0, 1.0), scr("O", 2, T0 + timedelta(hours=24), 1.0),
            scr("O", 3, T0 + timedelta(hours=48), 1.05)]
    if with_weight:
        recs.append(weight("O", T0, 70))
    rates = [60] * 10 + [20] * 14 + [60] * 60     # 20 mL/h at 70 kg = 0.29 mL/kg/h
    recs += [uo("O", h, T0 + timedelta(hours=h + 1), v) for h, v in enumerate(rates)]
    return recs


def test_oliguria_without_creatinine_rise_gives_episode():
    res = run(oliguria_records(), "O")
    assert len(res.episodes) == 1
    ep = res.episodes[0]
    # mean over 6 h (9..14): (2·60 + 4·20) / (70·6) = 0.476 < 0.5
    assert ep.onset == T0 + timedelta(hours=14)
    assert ep.max_stage == 2                        # 12 h: 8 hours at 20 → 0.476 < 0.5
    assert [t.stage for t in ep.transitions] == [1, 2]
    assert ep.transitions[1].observed == T0 + timedelta(hours=18)
    assert ep.baseline is None
    # the last hour with stage ≥ 1 is the 28th (12 h contain 8 oliguric hours);
    # 25..28 are normal hourly, but deviations follow them → end at the 29th hour
    assert ep.resolved == T0 + timedelta(hours=29)
    assert ep.onset_not_before is None              # creatinine before the start is not assessable


def test_urine_without_weight_not_assessable():
    res = run(oliguria_records(with_weight=False), "O")
    o = obs(res, "uo-O-15")
    assert o.stage is None and "weight" in o.missing
    assert res.episodes == []


def test_incomplete_window_not_assessable():
    recs = oliguria_records()
    recs = [r for r in recs if r.get("id") != "uo-O-12"]   # missing hour
    res = run(recs, "O")
    o = obs(res, "uo-O-15")      # 6 h window (11..16) is incomplete
    assert o.stage is None and "uo6h" in o.missing


def test_anuria_12h_stage_3():
    recs = [patient("N"), weight("N", T0, 70)]
    recs += [uo("N", h, T0 + timedelta(hours=h + 1), 0 if h >= 6 else 60) for h in range(20)]
    res = run(recs, "N")
    o = obs(res, "uo-N-17")      # 12 hours of zero urine output (7..18)
    assert o.stage == 3 and o.basis == "anuria12h"


def test_pre_admission_records_never_start_episode():
    """A positive creatinine of a previous admission and a value exactly at
    admission do not start an episode, but serve as history for the baseline."""
    adm = T0 + timedelta(days=20)
    recs = [patient("H", adm=adm, dis=adm + timedelta(days=5)),
            scr("H", 1, T0, 1.0), scr("H", 2, T0 + timedelta(days=1), 2.5),   # previous admission
            scr("H", 3, adm - timedelta(days=3), 1.0, setting="outpatient"),
            scr("H", 4, adm, 1.4),                                            # exactly admission
            scr("H", 5, adm + timedelta(hours=12), 1.1)]
    for variant in ("prospective", "retrospective"):
        res = run(recs, "H", variant=variant)
        assert res.episodes == [], variant
        assert not obs(res, "scr-H-2").in_admission and obs(res, "scr-H-2").stage is None
        assert not obs(res, "scr-H-4").in_admission
    # history works: the value after admission is assessed against the outpatient 1.0
    o = obs(run(recs, "H"), "scr-H-5")
    assert o.stage == 0 and o.baseline == 1.0
    recs.append(scr("H", 6, adm + timedelta(hours=20), 1.75))   # rise relative to 1.0 (nothing 48 h back — 7 days)
    res = run(recs, "H")
    assert len(res.episodes) == 1 and res.episodes[0].onset == adm + timedelta(hours=20)
    assert [m.id for m in res.episodes[0].members] == ["scr-H-6"]


# ------------------------------------------------------------------- RRT

def rrt(pid, start, end=None):
    recs = [{"patient": pid, "model": "Model RRT", "id": f"rrt-{pid}", "availableAt": ts(start),
             "startedAt": ts(start)}]
    if end:
        recs.append({"patient": pid, "model": "Model RRT", "id": f"rrt-{pid}",
                     "availableAt": ts(end), "endedAt": ts(end)})
    return recs


def test_rrt_start_is_stage_3_and_blocks_resolution():
    d = timedelta(days=1)
    recs = [patient("P"), scr("P", 0, T0, 1.0), scr("P", 1, T0 + d, 1.6),
            scr("P", 2, T0 + 2 * d, 1.1), scr("P", 3, T0 + 4 * d, 1.0), scr("P", 4, T0 + 5 * d, 1.0)]
    recs += rrt("P", T0 + 2 * d + timedelta(hours=6), T0 + 3 * d)
    res = run(recs, "P")
    ep = res.episodes[0]
    assert ep.max_stage == 3
    assert ep.transitions[-1].observation_id == "rrt-P"
    assert ep.resolved == T0 + 4 * d        # 1.1 on day 2 does not qualify: RRT within 48 h


def test_chronic_dialysis_excluded():
    recs = [patient("X"), scr("X", 0, T0 + timedelta(hours=1), 1.0),
            scr("X", 1, T0 + timedelta(hours=20), 5.0)] + rrt("X", T0 - timedelta(days=30))
    res = run(recs, "X")
    assert res.episodes == []
    assert all(o.stage is None for o in res.observations)


# ------------------------------------------------------------------ retrospective

def test_retrospective_ignores_availability_and_mimic_zero():
    res = run(late_records(), "L", variant="retrospective")
    first = obs(res, "scr-L-1")
    assert first.stage == 0 and "baseline" in first.missing      # mimic: ELSE 0
    tr = res.episodes[0].transitions[0]
    assert tr.recognized == tr.observed == T0 + timedelta(hours=40)


def test_retrospective_admission_min_looks_ahead():
    d = timedelta(days=1)
    recs = [patient("M"), scr("M", 1, T0, 1.6), scr("M", 2, T0 + d, 1.6), scr("M", 3, T0 + 3 * d, 0.8)]
    res = run(recs, "M", variant="retrospective", policy="admissionMin")
    o = obs(res, "scr-M-1")
    assert o.baseline == 0.8 and o.stage == 2     # baseline taken from the future
    pro = run(recs, "M")
    assert pro.episodes == []


def test_retrospective_uo_partitioned_by_stay():
    """kdigo_uo computes windows within stay_id: a gap between stays
    does not inflate the window duration."""
    def stay_recs(stay_field):
        recs = [patient("S", dis=T0 + timedelta(days=5)), weight("S", T0, 70)]
        hours = list(range(30)) + list(range(80, 110))        # two stays, 50 h gap
        for h in hours:
            r = uo("S", h, T0 + timedelta(hours=h + 1), 60)   # 0.86 mL/kg/h — normal
            stay = "1" if h < 50 else "2"
            if stay_field == "stayId":
                r["stayId"] = stay
            elif stay_field == "sourceRef":
                r["sourceRef"] = f"mimic:outputevents:{stay}:hourly"
            recs.append(r)
        return recs

    for how in ("stayId", "sourceRef"):
        res = run(stay_recs(how), "S", variant="retrospective")
        assert res.episodes == [], how
        assert obs(res, "uo-S-80").stage == 0
        assert obs(res, "uo-S-85").stage == 0          # 6 h entirely within the 2nd stay
    # without stay information the series is continuous — the first hour after the gap
    # gets a duration of 50 h, as before
    res = run(stay_recs(None), "S", variant="retrospective")
    assert obs(res, "uo-S-85").stage is not None and obs(res, "uo-S-85").stage >= 1


# --------------------------------------------------- expert decisions (gate V1)

def test_d10_2_anuria_threshold_parameter():
    recs = [patient("A2"), weight("A2", T0, 70)]
    # 12 hours with almost no urine: 12 mL in total over 12 h
    recs += [uo("A2", h, T0 + timedelta(hours=h + 1), 1 if h >= 6 else 60) for h in range(20)]
    o = obs(run(recs, "A2"), "uo-A2-17")
    assert o.stage == 2                                        # default "exactly 0"
    o = obs(run(recs, "A2", anuria_ml12=25), "uo-A2-17")
    assert o.stage == 3 and o.basis == "anuria12h"             # variant "≤ 25 mL over 12 h"
    # in mimic-code the window [t − 12, t] is 13 rows, hence one hour later
    o = obs(run(recs, "A2", variant="retrospective", anuria_ml12=25), "uo-A2-18")
    assert o.stage == 3 and o.basis == "anuria12h"
    assert obs(run(recs, "A2", variant="retrospective"), "uo-A2-18").basis != "anuria12h"


def test_d10_3_episode_baseline_revised_by_late_earlier_value():
    recs = [patient("B3"),
            scr("B3", 1, T0, 1.0, lag=timedelta(hours=100)),          # late, lower
            scr("B3", 2, T0 + timedelta(hours=24), 1.4),
            scr("B3", 3, T0 + timedelta(hours=36), 1.6)]
    res = run(recs, "B3")
    ep = res.episodes[0]
    assert ep.onset == T0 + timedelta(hours=24) and ep.baseline == 1.0
    before = run(snapshot_records(recs, T0 + timedelta(hours=60)), "B3")
    assert before.episodes == []                               # without the late value AKI is not visible


def test_d10_3_episode_baseline_fixed_inside_episode():
    d = timedelta(days=1)
    vals = [1.0, 1.0] + [2.1] * 10
    recs = [patient("B4", dis=T0 + 14 * d)] + [scr("B4", i, T0 + i * d, v) for i, v in enumerate(vals)]
    res = run(recs, "B4")
    late = obs(res, "scr-B4-11")       # rolling min7d = 2.1 would give stage 0
    assert late.stage == 2 and late.baseline == 1.0 and late.baseline_method == "episode"
    ep = res.episodes[0]
    assert ep.max_stage == 2 and ep.end_status == "censored" and ep.resolved is None
    retro = obs(run(recs, "B4", variant="retrospective"), "scr-B4-11")
    assert retro.stage == 0                                    # mimic-code: rolling


def test_d10_5_onset_bound_before_admission():
    adm = T0 + timedelta(days=10)
    recs = [patient("B5", adm=adm, dis=adm + timedelta(days=5)),
            scr("B5", 1, adm - timedelta(days=60), 1.0, setting="outpatient"),
            scr("B5", 2, adm - timedelta(days=3), 1.1, setting="outpatient"),
            scr("B5", 3, adm + timedelta(hours=2), 2.0)]
    ep = run(recs, "B5").episodes[0]
    assert ep.onset == adm + timedelta(hours=2)
    assert ep.onset_not_before == adm - timedelta(days=3)
    assert ep.onset_before_admission is True
    # with a normal value after admission there is no flag
    recs.append(scr("B5", 4, adm + timedelta(hours=1), 1.0))
    recs[-2] = scr("B5", 3, adm + timedelta(hours=20), 2.0)
    ep = run(recs, "B5").episodes[0]
    assert ep.onset_not_before == adm + timedelta(hours=1) and not ep.onset_before_admission


def test_c2_criteria_on_transitions():
    recs = [patient("C2"), scr("C2", 1, T0, 1.0), scr("C2", 2, T0 + timedelta(hours=12), 1.6),
            scr("C2", 3, T0 + timedelta(hours=24), 2.2)]
    res = run(recs, "C2")
    trs = res.episodes[0].transitions
    assert [(t.stage, t.criteria) for t in trs] == [
        (1, ["scrAbsolute", "scrRatio"]), (2, ["scrRatio"])]
    dfs = tables([res])
    assert list(dfs["transitions"].criteria) == ["scrAbsolute;scrRatio", "scrRatio"]
    # stage by 0.3/48 h without a baseline (a policy without min7d is not needed: 48 h ⊂ 7 days)
    o = obs(res, "scr-C2-2")
    assert o.criteria_str == "scrAbsolute;scrRatio"


def test_note1_creatinine_4_needs_acute_rise():
    d = timedelta(days=1)
    recs = [patient("K1"), scr("K1", 1, T0, 4.4), scr("K1", 2, T0 + d, 4.5), scr("K1", 3, T0 + 2 * d, 4.6)]
    for variant in ("prospective", "retrospective"):
        res = run(recs, "K1", variant=variant)
        assert obs(res, "scr-K1-3").stage == 0, variant
        assert res.episodes == []
    recs.append(scr("K1", 4, T0 + 3 * d, 4.9))                 # +0.3 over 48 h at ≥ 4.0
    o = obs(run(recs, "K1"), "scr-K1-4")
    assert o.stage == 3 and o.criteria_str == "scrAbsolute"


def test_c6_pre_admission_median():
    adm = T0 + timedelta(days=60)
    recs = [patient("M6", adm=adm, dis=adm + timedelta(days=5)),
            scr("M6", 1, adm - timedelta(days=50), 1.0, setting="outpatient"),
            scr("M6", 2, adm - timedelta(days=40), 1.0, setting="outpatient"),
            scr("M6", 3, adm - timedelta(days=30), 3.0, setting="outpatient"),
            scr("M6", 4, adm + timedelta(hours=5), 2.0)]
    o = obs(run(recs, "M6", policy="withPreAdmission"), "scr-M6-4")
    assert o.baseline == 1.0 and o.stage == 2                  # mean 1.67 would give 0


def test_c6_order_min7d_before_outpatient():
    adm = T0 + timedelta(days=60)
    recs = [patient("O6", adm=adm, dis=adm + timedelta(days=5), age=60, sex="F"),
            scr("O6", 1, adm - timedelta(days=30), 1.0, setting="outpatient"),
            scr("O6", 2, adm + timedelta(hours=2), 1.2),
            scr("O6", 3, adm + timedelta(days=3), 2.0)]
    for policy in ("withPreAdmission", "withImputed"):
        res = run(recs, "O6", policy=policy)
        first, second = obs(res, "scr-O6-2"), obs(res, "scr-O6-3")
        assert first.baseline_method == "preAdmission" and first.stage == 0
        # min7d first: 2.0 / 1.2 → stage 1 (with outpatient first it would be 2.0 / 1.0 → 2)
        assert second.baseline_method == "min7d" and second.baseline == 1.2 and second.stage == 1
    recs = [r for r in recs if r.get("id") != "scr-O6-1"]
    o = obs(run(recs, "O6", policy="withImputed"), "scr-O6-2")
    assert o.baseline_method == "imputed" and o.stage == 1        # 1,2 / 0,784 = 1,53


def test_c7_2_reversion_with_low_baseline():
    d = timedelta(days=1)
    vals = [0.5, 0.5, 0.85, 0.7, 0.7, 0.7]     # 0.7 > 1.25 × 0.5, but < 1.5 × and < +0.3
    recs = [patient("R2")] + [scr("R2", i, T0 + i * d, v) for i, v in enumerate(vals)]
    ep = run(recs, "R2").episodes[0]
    assert ep.resolved == T0 + 3 * d and ep.end_status == "resolved"


def test_c7_2_own_point_positive_creatinine_breaks_hold():
    """A deviation is also a creatinine positive at its point (≥ 1.5 × min7d),
    even if it is below the return threshold relative to the episode baseline."""
    d = timedelta(days=1)
    vals = [1.0, 1.0, 1.6, 0.6, 0.75, 1.6, 0.75, 0.95, 0.8, 0.8, 0.8, 0.8]
    recs = [patient("V7", dis=T0 + 14 * d)] + [scr("V7", i, T0 + i * d, v) for i, v in enumerate(vals)]
    res = run(recs, "V7")
    # 0.95 < 1.3 (return to 1.0), but 0.95 ≥ 1.5 × min7d 0.6 → deviation.
    # In the output its stage is 0: inside an episode the ratio is to the episode baseline.
    assert obs(res, "scr-V7-7").baseline_method == "episode"
    ep = res.episodes[0]
    assert ep.resolved == T0 + 8 * d    # the day-6 candidate is reset by the day-7 deviation


def test_c7_2_values_on_rrt_ignored():
    d = timedelta(days=1)
    recs = [patient("R3"), scr("R3", 0, T0, 1.0), scr("R3", 1, T0 + d, 2.5),
            scr("R3", 2, T0 + 3 * d, 1.0),                    # on RRT — not counted
            scr("R3", 3, T0 + 4 * d + timedelta(hours=6), 1.6),   # after RRT: deviation
            scr("R3", 4, T0 + 6 * d, 1.1), scr("R3", 5, T0 + 9 * d, 1.0)]
    recs += rrt("R3", T0 + 2 * d, T0 + 4 * d)
    res = run(recs, "R3")
    assert obs(res, "scr-R3-2").on_rrt
    ep = res.episodes[0]
    assert ep.resolved == T0 + 6 * d


def test_c7_2_oliguria_end_not_assessable_and_censoring():
    recs = [patient("U2", dis=T0 + timedelta(days=4)), weight("U2", T0, 70)]
    recs += [uo("U2", h, T0 + timedelta(hours=h + 1), 60 if h < 10 else 10) for h in range(30)]
    ep = run(recs, "U2").episodes[0]             # urine output stopped being measured at the 30th hour
    assert ep.resolved is None and ep.end_status == "endNotAssessable"
    d = timedelta(days=1)
    recs = [patient("U3", dis=T0 + 3 * d), scr("U3", 0, T0, 1.0), scr("U3", 1, T0 + d, 1.8)]
    assert run(recs, "U3").episodes[0].end_status == "censored"


def test_c7_3_relapse_links_previous():
    d = timedelta(days=1)
    vals = [1.0, 1.0, 1.6, 1.1, 1.0, 1.0, 1.7, 1.0, 1.0, 1.0]
    recs = [patient("Q2", dis=T0 + 12 * d)] + [scr("Q2", i, T0 + i * d, v) for i, v in enumerate(vals)]
    e1, e2 = run(recs, "Q2").episodes
    assert e1.previous is None and e2.previous == 1 and e2.hours_since_previous == 72


# -------------------------------------------------------------------- sample

@pytest.mark.parametrize("variant,policy", [
    ("prospective", "min7d"), ("prospective", "withPreAdmission"),
    ("prospective", "withImputed"), ("retrospective", "min7d"),
    ("retrospective", "admissionMin"),
])
def test_sample_stream_runs(tmp_path, variant, policy):
    assert main(["--stream", str(SAMPLE), "--variant", variant, "--policy", policy,
                 "--out", str(tmp_path)]) == 0
    for name in ("observations", "episodes", "transitions", "members", "patients"):
        assert (tmp_path / f"{name}.csv").exists()


def test_sample_expected_prospective():
    import pandas as pd
    from reference.run import run_all
    from reference.stream import load_stream
    dfs = tables(run_all(load_stream(SAMPLE)))
    ep = dfs["episodes"].set_index("patient")
    assert ep.loc["S-RISE", "onsetAt"] == "2150-03-03T00:00:00.000Z"
    assert ep.loc["S-RISE", "maxStage"] == 2
    assert ep.loc["S-RISE", "resolvedAt"] == "2150-03-05T12:00:00.000Z"
    assert ep.loc["S-LATE", "onsetAt"] == "2150-03-02T16:00:00.000Z"
    assert ep.loc["S-OLIG", "maxStage"] == 3
    assert "S-CKD" not in ep.index and "S-NOHX" not in ep.index
    o = dfs["observations"].set_index("id")
    assert o.loc["scr-S-CKD-2", "stage"] == "" and not o.loc["scr-S-CKD-2", "assessable"]
    p2 = tables(run_all(load_stream(SAMPLE), policy="withPreAdmission"))["observations"]
    assert p2.set_index("id").loc["scr-S-CKD-2", "stage"] == 0
