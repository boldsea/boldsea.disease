# Synthetic admission generator

*Translated from the Russian original, which is not published in this repository.*

The generator side of the "AKI Course" PoC. Specification: [SPEC.md](SPEC.md) (revision 2 — after the expert review of 10 trajectories). **Knowledge firewall:** the model-building side reads neither the code, nor `SPEC.md`, nor `out/truth/`; it receives only the streams `out/stream_*.jsonl`, `out/counterfactual*` and the review `review/`.

## Running

Requires Python 3.9+ (tested on 3.9), numpy, pandas, matplotlib, pytest. The environment is in `generator/.venv`:

```bash
python3 -m venv generator/.venv && generator/.venv/bin/pip install numpy pandas matplotlib pytest
```

From the project root:

```bash
generator/.venv/bin/python -m generator --seed 1 --out generator/out --review generator/review
```

The output is deterministic given `--seed`.

## Output

| Path | What | For whom |
| --- | --- | --- |
| `out/stream_train.jsonl` | Canonical stream, 200 admissions | model |
| `out/stream_tune.jsonl` | 100 | model |
| `out/stream_test.jsonl` | 200 | model (step 4) |
| `out/counterfactual.jsonl` | Variants of the histories of 30 test-set patients, id `<P>~cf1`, `<P>~cf2` | model (step 4) |
| `out/counterfactual_variants.json` | What was changed in each variant | expert (G3 expectations) |
| `out/truth/patients.jsonl` | Truth: class, injury onset, episodes, RRT, … | evaluation only |
| `out/truth/latent_hourly.csv` | Latent `g`, `h`, `S`, RRT clearance — hourly | evaluation only |
| `out/truth/review_map.json` | Classes of the review patients | evaluation only |
| `review/index.html`, `review/P*.png` | 10 training-set trajectories for the expert: creatinine (by collection time), availability delay, urine output, ICU, RRT sessions, drugs; no stages | expert |

Record format: SPEC Sec. 8 and [replayer/README.md](../replayer/README.md).

## Checks

```bash
generator/.venv/bin/python -m pytest generator/tests -q
```

Time format, order and set of fields, `availableAt ≥ observedAt`, outpatient records before admission, uniqueness of id and `sourceRef`, split by patient, no truth in the stream, determinism given the seed.

A run through the replayer checks only format deviations (exit code, `rejections`, `futureViolations`):

```bash
generator/.venv/bin/python generator/check_replay.py generator/out/stream_train.jsonl --out /tmp/gen-check --jobs 8
```
