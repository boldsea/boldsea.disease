# KDIGO reference implementation

*Translated from the Russian original, which is not published in this repository.*

An independent Python implementation of acute kidney injury (AKI) staging by KDIGO 2012. The BSL model is compared against it: kappa of the maximum stage and the error of the first-transition time (document 03, Sec. 2.2 and 4).

The code was written from the KDIGO text and the shared definitions in the brief. The model (`model/`, document 02), the probes and the generator were not read while writing it. The only cross-check was against the stream `replayer/sample/stream.jsonl`.

Next to it is the Sepsis-3 baseline implementation for stage 2: [sepsis/README.md](sepsis/README.md).

## Running

Requires Python 3.11+ with pandas, numpy and pytest. `reference/.venv` already has Python 3.12 with all dependencies. To recreate the environment:

```bash
python3.12 -m venv reference/.venv && reference/.venv/bin/pip install pandas numpy pytest
```

Commands are run from the project root:

```bash
reference/.venv/bin/python -m reference --stream replayer/sample/stream.jsonl --variant prospective --policy min7d --out out/ref-pro
```

```bash
reference/.venv/bin/python -m reference --stream replayer/sample/stream.jsonl --variant retrospective --policy min7d --out out/ref-retro
```

```bash
reference/.venv/bin/python -m pytest reference/tests -q
```

| Option | Meaning |
| --- | --- |
| `--variant` | `prospective` (the main one; the threshold is checked against it) or `retrospective` (mimic-code conventions) |
| `--policy` | Baseline. For the prospective variant: `min7d` (default), `withPreAdmission`, `withImputed`. For the retrospective one: `min7d`, `admissionMin` |
| `--hold-hours` | How many hours without deviations are needed for an episode to end; default 48 |
| `--anuria-ml` | Anuria threshold: 12 h urine output sum ≤ threshold, mL. Default 0 ("exactly zero", as in mimic-code); 25 is a variant for sensitivity analysis (D10.2) |
| `--patients A,B` | Process only these patients |
| `--out` | Folder for the CSV files and `meta.json` |

Speed: 500 admissions of 14 days each with hourly urine output are processed in about 12 s.

## Output

All times are in the format `YYYY-MM-DDTHH:MM:SS.sssZ`. An empty cell means there is no value.

**`observations.csv`**: one row for each creatinine, each hour of urine output and each RRT start.

| Field | Meaning |
| --- | --- |
| `id`, `patient`, `model`, `observedAt`, `availableAt`, `value` | From the stream. For RRT, `observedAt` = `startedAt` |
| `stage` | Final stage of the observation (0–3). Empty means "not assessable" |
| `assessable` | Whether the observation is assessable |
| `missing` | What was missing: `baseline;creatinine48h`, `weight`, `uo6h` (the 6 h window is not fully filled), `chronicDialysis` |
| `baseline`, `baselineMethod` | Creatinine baseline and where it came from: `min7d`, `preAdmission`, `imputed:<method>`, `admissionMin` |
| `basis` | Which criterion gave the stage: `ratio>=3.0`, `scr>=4.0&acute`, `ratio>=2.0`, `rise>=0.3/48h`, `ratio>=1.5`, `uo24h<0.3`, `anuria12h`, `uo12h<0.5`, `uo6h<0.5`, `rrt` |
| `criteria` | Criteria that give the observation's stage (Ss2), separated by `;`: `scrAbsolute` (rise of 0.3 mg/dL in 48 h; together with it ≥ 4.0 → 3), `scrRatio` (ratio to baseline; together with it ≥ 4.0 → 3), `uo`, `rrt` |
| `recognizedAt` | Time the final stage was recognized |
| `weight`, `inAdmission`, `note` | Weight for urine output; whether the observation falls within the admission; notes |

**`episodes.csv`**: `patient`, `episode`, `onsetNotBefore`, `onsetAt`, `maxStage`, `resolvedAt`. In addition:

- `endStatus`: `resolved`; `censored` — the episode is not closed by discharge; `endNotAssessable` — an oliguria-only episode where urine output stopped being measured before normalization (the last hour of urine output is more than 6 h before discharge);
- `onsetPossiblyBeforeAdmission` — there are no normal values after admission before the episode onset; then `onsetNotBefore` is the last normal value before admission (D10.5);
- `previousEpisode`, `hoursSincePrevious` — for a recurrence: the number of the earlier episode and the hours from its end to the onset of the new one (Ss7.3);
- `onsetRecognizedAt`, `onsetId`, `baseline` (the episode baseline), `resolvedId`, `resolutionConfirmedAt` — the time when the end can be confirmed: max(availability of the value, value + 48 h). If the episode has not ended, `resolvedAt` is empty.

**`transitions.csv`**: `patient`, `episode`, `stage`, `stageObservedAt`, `recognizedAt`, `criteria` — the criteria by which the stage was reached at that time (over all observations of the episode with the same `observedAt`). In addition: `fromStage`, `observationId` (the observation that first reached the stage) and `recognizedById` (the observation by which the stage was learned earliest). A row is written for each rise of the episode stage. If the stage jumped from 0 straight to 2, there is one row `stage = 2`. The first row of an episode is its first transition.

**`members.csv`**: `patient`, `id`, `model`, `observedAt`, `episode`. An episode includes all observations from the onset up to the value that ended it (inclusive).

**`patients.csv`**: `patient`, `admittedAt`, `dischargedAt`, `excluded`, `episodes`, `maxStage`, `anyAssessable`. The maximum stage per admission for kappa is taken from here. 0 means there was no episode.

## Definitions (shared with the model)

Thresholds are compared with a tolerance of 1e-9. Values in the stream are decimal, while in binary arithmetic 1.4 − 1.1 = 0.2999…

**Creatinine** (`kdigo.creatinine_stage`). Notation: "acute rise" means a rise of ≥ 0.3 mg/dL over the minimum of the previous 48 h, or creatinine ≥ 1.5 × baseline.

- **Stage 3:** ≥ 3.0 × baseline, or creatinine ≥ 4.0 with an acute rise, or RRT start. A stable creatinine ≥ 4.0 without a rise does not give stage 3: this is expert remark 1, and mimic-code does the same.
- **Stage 2:** ≥ 2.0 × baseline.
- **Stage 1:** acute rise.
- **Stage 0:** in all other cases, if assessment is possible.
- The stage by a rise of 0.3 mg/dL in 48 h does not need a baseline.

Windows of "previous" values: `[t − 48 h, t)` and `[t − 7 d, t)`. The observation itself and values after it are not in the windows.

**Baseline** (`prospective.baseline_for`):

- `min7d` — the minimum creatinine over the 7 days before the observation, including outpatient values.
- `withPreAdmission` — the expert's order (Ss6): 1) `min7d`, if there are values in the 7 days before the observation; 2) otherwise the median of outpatient (`setting = outpatient`) values 7–365 days before admission. In the first version of the reference implementation, outpatient values came first and the mean was taken. The "7 days" in KDIGO is the time over which the rise develops, not the age of the baseline value, so a stable outpatient value is a legitimate baseline.
- `withImputed` — like `withPreAdmission`, then the imputed level: back-calculation from MDRD at eGFR 75 from the patient's `age` and `sex`, no race coefficient, only without signs of CKD known at T (code N18 / 585 in `Model Diagnosis` records, creatinine before admission). Since AKI v2.15 the reference implementation computes it itself; before that it took the ready number from the stream.

**Not assessable.** If there is neither a baseline nor a value within 48 h, the observation is "not assessable" (rather than getting stage 0). Then `missing = baseline;creatinine48h`.

**Urine output** (`prospective.eval_urine`):

- A W-hour window is the values with `observedAt` in `(t − W, t]`. The window counts only if it has at least W hourly values.
- Mean urine output = sum / (weight × W).
- **Stage 1:** < 0.5 mL/kg/h over 6 h.
- **Stage 2:** < 0.5 mL/kg/h over 12 h.
- **Stage 3:** < 0.3 mL/kg/h over 24 h, or anuria: 12 h sum ≤ `--anuria-ml` (default exactly 0).
- Weight is the latest one with `observedAt` ≤ t; if there is none, the first known one. If the weight is taken "from the future", the stage is recognized no earlier than its `availableAt`. Without weight (there is no imputation, V.4) or without a full 6 h window, urine output is not assessable.

**Episode** (`episodes.build_episodes`):

- **Onset** is the first observation (creatinine, urine output hour or RRT start) with stage ≥ 1 made after the end of the previous episode.
- `onsetNotBefore` is the left bound of the interval in which **the criterion is met** (D10.5): the last stage-0 creatinine before the onset, not taken on RRT and not earlier than the end of the previous episode. It is not itself part of the episode. The bound does not mean the injury started no earlier: creatinine lags, and the injury may start further to the left.
- If the first episode has no such value after admission, the bound is the last normal value before admission (outpatient included), and `onsetPossiblyBeforeAdmission` is set. A pre-admission value counts as normal if, by its own past values, it has stage 0. If its stage cannot be assessed, it counts as normal if it does not meet the stage 1 criteria relative to the episode baseline.
- **Episode baseline** (D10.3) is the baseline of the first creatinine of the episode with stage ≥ 1:
  - it is fixed on the observation time scale and takes into account all values taken before that creatinine (within 7 days), even if they arrived later. So a late, lower result revises the baseline;
  - within the episode, the ratio for subsequent creatinines is computed against it, not against the rolling min7d (`baselineMethod = episode`). The 48 h rise stays rolling;
  - until the episode baseline is recognized, recognition uses the rolling one;
  - the rule applies only in the prospective variant; the retrospective one keeps the mimic-code stages.
- **End of an episode with creatinine** (Ss7.2) is the first value at which the stage 1 criteria relative to the episode baseline are not met: creatinine < 1.5 × baseline **and** < baseline + 0.3 mg/dL, and no rise of 0.3 in 48 h.
- **End of an oliguria-only episode** (no creatinine with stage ≥ 1 yet) is the first fully filled 6 h window with mean ≥ 0.5 mL/kg/h.
- **Hold.** The end counts only if within `[t, t + 48 h]`:
  - there are no deviations: no creatinine that fails the end condition; no creatinine positive by KDIGO at its own point (rise ≥ 0.3 in 48 h or ≥ 1.5 × min7d — by the rolling min7d, even if within the episode it has stage 0 against the episode baseline in the output); no observations with stage ≥ 1, oliguria included;
  - at no point is there active RRT.
- **RRT.** Creatinine taken during RRT is not part of the series — neither as an end nor as a deviation. So the 48 h are in effect counted from the value after RRT ends.
- The end is confirmed even when the 48 h end after discharge: time runs on without data.
- **An unclosed episode** gets `censored`. If it is an oliguria-only episode and urine output stopped being measured before normalization, it gets `endNotAssessable`.
- **A new episode** starts only with an observation after the end of the earlier one, with no minimum interval (Ss7.3). It refers to the earlier one (`previousEpisode`, `hoursSincePrevious`), and its baseline is computed by the same rule.
- **Chronic dialysis.** Patients on chronic dialysis are excluded: they have no episodes, and their observations are not assessed. The marker is `chronicDialysis: true` in the patient record or RRT started before admission.

**Admission.** An episode is born only by an observation (creatinine, urine output hour) or an RRT start strictly after `admittedAt`. Only observations with `observedAt` in `(admittedAt, dischargedAt]` are assessed and included in episodes. Records before admission and exactly at the moment of admission serve only as history for the baseline and the 48 h window: outpatient values, past admissions (up to 365 d). Such records get no stage, do not give birth to an episode and are not part of one. This is agreed with the model: on MIMIC-IV demo, a positive creatinine from a past admission gave birth to an empty episode. The retrospective variant follows the same rule.

### How the reference implementation resolved ambiguous points

These decisions do not change the shared definitions; they refine what the definitions are silent about. If there is a discrepancy with the model, these are the first to check.

1. A creatinine with a rise of 0.3 mg/dL in 48 h cannot end an episode, even if it is below the return thresholds. This happens when the rise is computed from a low 48 h minimum.
2. During an episode that started with creatinine, oliguria (stage ≥ 1 by urine output) also counts as a deviation.
3. The value that ended the episode is part of the episode (`members`).
4. A transition is recorded on a rise of the episode stage. Decreases within an episode are not written.
5. Nephrotoxic drugs do not affect the stage and do not appear in the output.
6. "Urine output monitoring stopped" means the last hour of urine output is more than 6 h before discharge.
7. A repeated `id` of a measurement counts as a correction of the value. Availability stays from the first record: the reference implementation does not model the revision of a corrected value over time.

### Known limitation (expert remark 3)

AKI at admission followed by a fall in creatinine (for example, 1.79 → 0.83) is not recognized prospectively. At admission, creatinine is "not assessable", and there is no further rise. The model works the same way. The retrospective variant with `admissionMin` (the minimum over the admission) gives stage 2 here. In the cross-check, such a discrepancy belongs to the "definition" class, not "model error".

## Two time scales

- **By observation.** Stages and episodes are built from `observedAt` and the final stages of observations. This gives `onsetAt`, `stageObservedAt`, `resolvedAt`.
- **Recognition.** For each observation and each level k, the stage is recomputed at each moment T when a relevant record becomes available. That is the availability time of the observation itself, of past creatinines, of urine output hours in the 24 h window and of weights. For each T, only records with `availableAt` ≤ T are considered. `recognized[k]` is the first T at which the stage is ≥ k.
- `recognizedAt` of a transition to stage k is the minimum of `recognized[k]` over the episode's observations with stage ≥ k. So it can rest on a later observation that arrived earlier (example: S-LATE below).
- **RRT start** is recognized at the availability time of the start record.

The output is the final picture, when everything is known. What the episodes looked like at time T is shown by `run.snapshot_records(records, T)`: it selects the records available by T, and the episodes can be recomputed from them (this is how the shift of an onset by a late result is checked).

## Variants and their differences

### Prospective (`--variant prospective`)

Everything is described above. Only past observations are used, and recognition takes availability into account. This variant is the main one; the threshold is checked against it (kappa ≥ 0.9; median time error ≤ 1 h).

### Retrospective (`--variant retrospective`)

Reproduces the mimic-code SQL concepts for MIMIC-IV (`concepts/organfailure`) on the canonical records:

- **`kdigo_creatinine`:**
  - creatinine from (admission − 7 d) to discharge, values ≤ 150;
  - values with the same `charttime` are averaged;
  - `creat_low_past_48hr` and `creat_low_past_7day` are the minimums over `[t − 48 h, t)` and `[t − 7 d, t)`.
- **`kdigo_stages.cr_stg`** — the same `CASE`; the criterion "≥ 4.0 with an acute rise" is written as `creat_low_past_48hr ≤ 3.7` or ≥ 1.5 × the 7-day minimum.
- **`kdigo_uo`:**
  - everything is computed within a stay (`PARTITION BY stay_id`). The stay of a record is taken from the `stayId` field, otherwise from the MIMIC adapter's `sourceRef` (`mimic:outputevents:<stay_id>:…`). If there is neither, the urine output series counts as one stay;
  - the window is `RANGE BETWEEN W hours PRECEDING AND CURRENT ROW`, that is `[t − W, t]`, rows of the same stay only;
  - the window duration is the sum of `hours_since_previous_row` (the first row of a stay has 1 h, so the gap between stays does not fall into the window);
  - rate = sum / weight / duration;
  - stages are assigned at durations ≥ 6 / 12 / 24 h.
- **`weight_durations`** — each weight applies until the next one; the first is applied retroactively from admission.
- **`kdigo_stages.uo_stg`** — in the first 6 h of a stay, the urine output stage is 0.
- **`--policy admissionMin`** — a baseline in the spirit of `creatinine_baseline`: the minimum creatinine over the whole admission, future values included. If it is > 1.1 and the patient has an imputed level (MDRD over all data), that is taken (mimic-code uses MDRD by age, sex and race at this point).

Episodes are not defined in mimic-code. To make the variants comparable, the same episode rules are applied to the retrospective stages.

### How the retrospective variant differs from the prospective one

| Aspect | Prospective | Retrospective (mimic-code) |
| --- | --- | --- |
| Availability | Taken into account: recognition ≥ `availableAt` | Not taken into account: `recognizedAt` = `observedAt`, a late result is "known" at once |
| No baseline and no value within 48 h | "Not assessable", no stage | Stage 0: `CASE … ELSE 0`, comparisons with NULL are false. The mark stays in `missing` and `note` |
| Creatinine before admission | All there is (7 d window; 365 d for `withPreAdmission`) | Only from (admission − 7 d) |
| Repeats at one moment | Each value is a separate observation | Averaged |
| Urine output window | `(t − W, t]`, all W hourly values needed, divisor W | `[t − W, t]` (W + 1 rows with hourly data), divisor is the actual duration ≥ W. Missing hours do not prevent assessment |
| Start of urine output | From the first full window | First 6 h of the stay: stage 0 |
| Weight | Latest by `observedAt` ≤ t among available ones, otherwise the first available | First weight applied retroactively from admission |
| Baseline | `min7d`, `withPreAdmission`, `withImputed`, past only | `min7d` is also past only by observation time. `admissionMin` is the minimum over the whole admission, that is, look-ahead |
| RRT | Stage 3 from the start time | The same. mimic-code assigns 3 to every RRT record, but this does not affect the maximum stage or the first transition |

Important: in `kdigo_creatinine` from MIMIC-IV, the 7-day baseline is computed from past values relative to the observation time. The "look-ahead" in mimic-code is made of three things: ignoring the availability time (`storetime`), carrying the first weight backwards, and the baseline over the whole admission in `creatinine_baseline`. The last one is turned on by the `admissionMin` policy.

The sample shows how this works:

- For S-LATE, the retrospective recognition time equals the observation time (03-02 16:00), while the prospective one is 03-03 02:00.
- For S-OLIG, the urine output onset in the retrospective variant is an hour later (21:00 versus 20:00): the mimic-code window takes in one more row.

## Expected result on the sample (prospective, `min7d`)

| Patient | Reference implementation |
| --- | --- |
| S-RISE | Stage 2. Onset 03-03 00:00 (not before 03-02 00:00), end 03-05 12:00. Transitions: 1 — observation 03-03 00:00, recognized 02:00; 2 — 03-03 12:00, recognized 15:00 |
| S-LATE | Stage 2. Onset 03-02 16:00 by the late result (available 03-03 22:00). Stage 1 recognized at 03-03 02:00 by the next value: recognition 10 h after observation |
| S-OLIG | Stage 3. Onset 03-02 20:00 by urine output; stage 2 at 03-03 00:00, stage 3 at 03-03 16:00 (< 0.3 over 24 h), before RRT start at 22:00. The episode has not ended (`censored`): creatinine 1.5 is not below 1.5 × 1.0 |
| S-CKD | No episode; 03-10 "not assessable". With `withPreAdmission`: stage 0 (baseline 1.9) |
| S-NOHX | No episode; "not assessable" |

## Structure

| File | Contents |
| --- | --- |
| `stream.py` | Reading JSONL, merging repeated `id`s |
| `kdigo.py` | Stage thresholds and rules, writing the per-observation result |
| `prospective.py` | Baseline, creatinine and urine output assessment, recognition times |
| `retrospective.py` | mimic-code conventions |
| `episodes.py` | Episode onset and end, transitions |
| `run.py` | Run over patients, tables, `snapshot_records` |
| `__main__.py` | CLI |
| `tests/` | pytest |
