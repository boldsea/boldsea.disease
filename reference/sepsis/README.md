# Sepsis-3 baseline implementation

*Translated from the Russian original, which is not published in this repository.*

Sepsis-3 in Python on top of stream v3 (`adapter/mimic_demo.py --scope all`), following the mimic-code conventions (`suspicion_of_infection`, `sofa`, `sepsis3`, commit `303d26c`). It is needed for K8 of document 14: the BSL model and the effort are compared against it. Like the retrospective variant of the AKI reference implementation (`reference/`), it repeats the mimic-code conventions, but works on the stream records rather than on the MIMIC tables. Every inference has grounds: the ids of stream records.

The BSL sepsis model (R3) is built from Singer 2016 / Seymour 2016, not from this code (document 14, Sec. 4).

## Running

Environment: `reference/.venv` (pandas). The mimic-code reference implementation must be built: `reference/mimic_code/build.py`, then `records.py`.

```bash
reference/.venv/bin/python -m reference.sepsis --stream data/mimic-iv-demo/stream-v3/stream.jsonl --out reference/sepsis/out
```

```bash
reference/.venv/bin/python -m reference.sepsis --stream data/mimic-iv-demo/stream-v3/stream.jsonl --out reference/sepsis/out-align --no-prospective --align reference/mimic_code/out
```

```bash
reference/.venv/bin/python -m reference.sepsis.compare --base reference/sepsis/out
```

Bitemporal table of inferences from a single pass (Ph2). `--check` is a cross-check against a full recomputation at every moment (≈ 70 s), `--base` is a cross-check of the course of the inference against `sepsis_by_stay.csv`:

```bash
reference/.venv/bin/python -m reference.sepsis.bitemporal --stream data/mimic-iv-demo/stream-v3/stream.jsonl --out reference/sepsis/out-bitemporal --check --base reference/sepsis/out
```

| Option | What it does |
| --- | --- |
| `--no-prospective` | Retrospective pass only (1 s instead of 56 s on 257 admissions) |
| `--align <dir>` | The data are aligned to what mimic-code `sofa` sees. Platelets, bilirubin and creatinine without `hadm_id` are removed (emergency department; mimic takes blood gases by `subject_id`, so they stay). Mechanical ventilation is taken from mimic `ventilation`. The hour grid is built from the first heart rate (`icustay_times`). Needed to separate discrepancies due to data from discrepancies in the implementation of the rules |
| `--patients A,B` | Only these patients |

## Output

- `suspicion.csv` — per antibiotic:
  - the pairing with a culture, "before" (72 h) or "after" (24 h);
  - `suspected_infection_time`;
  - `pair_known_at` — when both elements of the pair became available.
- `sofa.csv` — per hour of a stay (`hr ≥ 0`): component scores for the hour, 24 h maximums and `sofa_24hours`.
- `sepsis_by_stay.csv` — per stay that has a suspicion with an antibiotic within the stay:
  - `sepsis3` and the inference: time of suspicion, antibiotic, culture, `sofa_time`, scores;
  - `basis` — record ids: antibiotic, culture and the records of each non-zero component in the `sofa_time` hour;
  - prospective part: `recognized_at` — the first moment when sepsis is inferred from what is known by then;
  - the inference at that moment;
  - `revisions` — how many times the inference changed after recognition;
  - `course` — the moments when the inference changed.
- `compare.json` — cross-check with mimic-code.

## How it works

| File | What it does |
| --- | --- |
| `records.py` | Reading the stream. A repeated `id` is an update: the end of an interval and a culture result have their own availability. `Patient.known(t)` is the as-of-*t* view |
| `sofa.py` | Hourly SOFA of a stay: hour window (end − 1 h, end], 24 h maximum, absence = 0. Rules as in mimic-code: PaO₂/FiO₂ with the FiO₂ of the same specimen or the latest bedside one within 4 h; GCS carrying the previous row forward for 6 h, "No Response-ETT" = 15; infusions active at the end of the hour; 24 h urine output with coverage of 22–30 h |
| `sepsis3.py` | Suspicion per antibiotic and Sepsis-3 per stay. The prospective pass is a recomputation from scratch at every moment data of the stay arrive (from start − 72 h to end + 72 h); unclosed intervals count as running until the moment of the view |
| `compare.py` | Cross-check with `reference/mimic_code/out` |
| `bitemporal.py` | Bitemporal table of inferences: one pass over the arrival moments, recomputation of only the affected hours, each version of an inference has recording and revocation times. The view at *t* is a filter on the table. Output: `bitemporal.csv`, `course.csv` (course of the sepsis inference), `meta.json` |

## Result (19 November; stream v3, 257 admissions)

**Suspicion:** 877 antibiotics on both sides.
- Suspicion and its time matched for 876.
- One discrepancy: the antibiotic was given after discharge, and mimic-code found a culture of the subject for it outside the admission window. The stream has no such culture.

**Sepsis-3 per stay:**

| | Without alignment | With `--align` |
| --- | --- | --- |
| Stays with sepsis: baseline implementation / mimic / common | 61 / 60 / 60 | 60 / 60 / 60 |
| Time of suspicion matched | 60 of 60 | 60 of 60 |
| `sofa_time` matched | 47 of 60. Of the 13 discrepancies, 10 are by ±1 h, one by 2 h, two are 5–6 h earlier in the base | 60 of 60 |
| SOFA score at `sofa_time` matched | 51 of 60 | 60 of 60 |
| SOFA hours: `sofa_24hours` agreement | 95.3 % | 98.3 % |

With the data aligned, the baseline implementation fully reproduces mimic-code at the level of the inference. The remainder by hours:
- kidneys, 98.3 % over 24 h — the stream spreads urine output over hours, while mimic works with raw rows (like the class `uo:hourly_vs_raw` for AKI);
- coagulation and liver, 99.85 % — tests outside the stream's admission interval.

**Discrepancy classes without alignment** are discrepancies in the data, not in the rules:

| Class | What | Where it shows |
| --- | --- | --- |
| `grid:first_heart_rate` | The mimic hour grid runs from the first heart rate, ours from the stay `intime`. The hour shifts if the heart rate was recorded after the start of the next hour | 10 of the 13 `sofa_time` discrepancies (by ±1 h); 291 hours only in the base |
| `lab:no_hadm` | Emergency department platelets, bilirubin and creatinine (without `hadm_id`) are in the stream; mimic `sofa` joins them by `hadm_id` and does not see them | Extra stay 33846653 (kidneys 1 by emergency department creatinine); in the base, `sofa_time` of two stays 5–6 h earlier; kidneys and liver in some of the hours |
| `vent:procedures` | Mechanical ventilation in the stream is procedures (`procedureevents`); in mimic it is a status from the ventilator settings | Respiration over 24 h: 98.9 % versus 100 % with alignment |
| `uo:hourly_vs_raw` | Hourly urine output versus raw rows | Kidneys by hour: 73 % (in mimic, the component is empty in an hour without a urine output row, ours is 0), over 24 h: 96.8 % |

**Prospectively** (the same in both modes):
- 61 of 61 cases recognized, each no earlier than the second element of the "antibiotic – culture" pair.
- Recognition delay after `sofa_time`: median 3 h, 75th percentile 13 h, maximum 85 h. After the time of suspicion: median 7.7 h, maximum 66 h.
- In 60 cases, the first inference matched the final one.
- In one (M20044587), a late test 19 min later moved `sofa_time` one hour earlier. This is a retroactive revision.

## Limitations

- Only the 4 SOFA vasopressors are counted. Phenylephrine and vasopressin are in the stream; mimic `sofa` does not count them.
- Baseline SOFA is taken as 0, as in mimic-code. This is one of the places where the BSL model must differ (K6).
- The as-of-*t* view in `prospective` is a recomputation from scratch (55 s); from a single pass, the bitemporal table `bitemporal.py` (7.9 s). The view is only at arrival moments. The effort log is in [EFFORT.md](EFFORT.md).
