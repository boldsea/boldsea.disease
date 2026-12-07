"""Checks of the generator output: format, time order, uniqueness, determinism, separation of ground truth."""
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import pytest

from generator.output import ORDER, build_cohort, write_all

TS = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")
TIME_FIELDS = ("admittedAt", "dischargedAt", "observedAt", "availableAt", "startedAt", "endedAt")
FILES = ["stream_train.jsonl", "stream_tune.jsonl", "stream_test.jsonl", "counterfactual.jsonl"]
REQUIRED = {
    "Model Patient": {"patient", "model", "admittedAt", "dischargedAt"},
    "Model Creatinine": {"patient", "model", "id", "observedAt", "availableAt", "setting", "sourceRef", "value"},
    "Model UrineOutput": {"patient", "model", "id", "observedAt", "availableAt", "sourceRef", "value"},
    "Model Weight": {"patient", "model", "id", "observedAt", "availableAt", "sourceRef", "value"},
    "Model RRT": {"patient", "model", "id", "availableAt", "sourceRef"},
    "Model Nephrotoxic": {"patient", "model", "id", "availableAt", "sourceRef"},
}
ALLOWED = set(ORDER)


def generate(seed, out):
    hosps, s_cf = build_cohort(seed)
    write_all(hosps, s_cf, out)
    return out


@pytest.fixture(scope="module")
def out1(tmp_path_factory):
    return generate(1, tmp_path_factory.mktemp("seed1a"))


def load(path):
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    assert lines[-1] == ""
    return [json.loads(x) for x in lines[:-1]], lines[:-1]


def all_records(out):
    return {name: load(out / name) for name in FILES}


def digest(out):
    h = hashlib.sha256()
    for p in sorted(out.rglob("*")):
        if p.is_file():
            h.update(str(p.relative_to(out)).encode())
            h.update(p.read_bytes())
    return h.hexdigest()


def test_counts(out1):
    recs = all_records(out1)
    pats = {n: {r["patient"] for r in recs[n][0]} for n in FILES}
    assert len(pats["stream_train.jsonl"]) == 200
    assert len(pats["stream_tune.jsonl"]) == 100
    assert len(pats["stream_test.jsonl"]) == 200
    s = [pats[f"stream_{x}.jsonl"] for x in ("train", "tune", "test")]
    assert not (s[0] & s[1] or s[0] & s[2] or s[1] & s[2]), "split by patients"
    base = {p.split("~")[0] for p in pats["counterfactual.jsonl"]}
    assert len(base) == 30 and base <= s[2]
    assert all(re.fullmatch(r"P\d{4}~cf[12]", p) for p in pats["counterfactual.jsonl"])


def test_format_and_order(out1):
    for name, (recs, lines) in all_records(out1).items():
        for r, line in zip(recs, lines):
            assert set(r) <= ALLOWED, (name, set(r) - ALLOWED)
            keys = list(r)
            assert keys == [k for k in ORDER if k in r], ("field order", keys)
            assert keys[-1] == "value" or "value" not in r
            assert REQUIRED[r["model"]] <= set(r), (r["model"], r)
            assert "#" not in line and "\\n" not in line and "\\r" not in line
            for f in TIME_FIELDS:
                if f in r:
                    assert TS.match(r[f]), (f, r[f])
            if "observedAt" in r:
                assert r["availableAt"] >= r["observedAt"]
            if r["model"] in ("Model UrineOutput", "Model Weight"):
                assert r["availableAt"] == r["observedAt"]
            if r["model"] == "Model Creatinine":
                assert r["setting"] in ("inpatient", "outpatient")
                assert isinstance(r["value"], (int, float)) and r["value"] > 0
            if "sourceRef" in r:
                assert r["sourceRef"].startswith(f"gen:{r['patient']}:")
            if "id" in r:
                assert r["patient"] in r["id"]


def test_times_vs_admission(out1):
    for name, (recs, _) in all_records(out1).items():
        adm = {r["patient"]: r for r in recs if r["model"] == "Model Patient"}
        assert len(adm) == len({r["patient"] for r in recs})
        for r in recs:
            a = adm[r["patient"]]
            assert a["admittedAt"] < a["dischargedAt"]
            if r["model"] == "Model Creatinine" and r["setting"] == "outpatient":
                assert r["observedAt"] < a["admittedAt"] and r["availableAt"] < a["admittedAt"]
            elif "observedAt" in r:
                assert a["admittedAt"] <= r["observedAt"] <= a["dischargedAt"]
            for f in ("startedAt", "endedAt"):
                if f in r:
                    assert a["admittedAt"] <= r[f] <= a["dischargedAt"]
                    assert r["availableAt"] >= r[f]


def test_ids_unique(out1):
    seen = Counter()
    upd = defaultdict(list)
    for name, (recs, _) in all_records(out1).items():
        pats = [r["patient"] for r in recs if r["model"] == "Model Patient"]
        assert len(pats) == len(set(pats))
        for r in recs:
            if "id" not in r:
                continue
            seen[r["id"]] += 1
            upd[r["id"]].append(r)
    for i, n in seen.items():
        if n == 1:
            continue
        rs = upd[i]
        assert n == 2 and rs[0]["model"] in ("Model RRT", "Model Nephrotoxic"), i
        assert "startedAt" in rs[0] and "endedAt" in rs[1] and rs[0]["startedAt"] <= rs[1]["endedAt"], i
    refs = Counter(r["sourceRef"] for n in FILES for r in load(out1 / n)[0]
                   if "sourceRef" in r and "endedAt" not in r)
    assert max(refs.values()) == 1


def test_stream_sorted_by_patient_then_availability(out1):
    for name, (recs, _) in all_records(out1).items():
        last = {}
        order = []
        for r in recs:
            p = r["patient"]
            if not order or order[-1] != p:
                assert p not in order, "patient split apart"
                order.append(p)
                assert r["model"] == "Model Patient"
                continue
            assert r["availableAt"] >= last.get(p, ""), (p, r)
            last[p] = r["availableAt"]


def test_truth_separate(out1):
    truth = [json.loads(x) for x in open(out1 / "truth" / "patients.jsonl")]
    assert len(truth) == 500
    leaks = {"cls", "episodes", "g0", "sBase", "onset", "split", "injuryOnset"}
    for name, (recs, _) in all_records(out1).items():
        for r in recs:
            assert not (set(r) & leaks)
    assert (out1 / "truth" / "latent_hourly.csv").stat().st_size > 0


def test_determinism(out1, tmp_path):
    assert digest(out1) == digest(generate(1, tmp_path / "again"))


def test_seed_changes_output(out1, tmp_path):
    assert digest(out1) != digest(generate(2, tmp_path / "other"))
