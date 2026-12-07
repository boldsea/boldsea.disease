# Stage 2 claims

*Translated from the Russian original, which is not published in this repository.*

*Stage 2 claims K1–K9: criteria, what checks them and what the check on MIMIC demo showed*

Revision 1 · 19 November 2026 (extended until 22 November) · to [14-stage-2-plan.md](14-stage-2-plan.md) (claims: Sec. 3, work items: Sec. 5), [12-stage-1-claims.md](12-stage-1-claims.md), [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md)

---

## 0. Frame

Stage 2 tests the mechanism on a second model that stands next to the first: the sepsis model (Sepsis-3) and the AKI model execute on one graph over the shared MIMIC demo observations. Claims and initial criteria: document 14, Sec. 3. Clinical accuracy is not part of the stage. mimic-code is a reference implementation, not the truth.

Statuses as in document 12: **Confirmed** or **Not confirmed**, with the reason at the level of a model rule or engine behaviour.

**Refinements of the criteria.** The criteria of document 14 were fixed before the first run of the sepsis model. In R4 four of them were refined; none was weakened after seeing the result:
- **K2.** If a patient has no AKI case while the renal component is ≥ 1 (creatinine raised without a KDIGO increase), "shared with the closure of an AKI case" is impossible by definition. Then the check is that the same observation is grounds of the AKI model's own inferences on the record (`stageScr` and others).
- **K3.** The comparison with mimic-code goes through the baseline implementation. The baseline implementation matched mimic-code on suspicion for 876 of 877 antibiotics (R2), and it shares record ids with the model. Sepsis per admission is compared across all three directly.
- **K4.** 20 patients were chosen at random (seed 1) among the 56 patients with a sepsis case whose full run takes no more than 30 s. This biases towards shorter admissions: every view is a separate run from the start of the stream.
- **K5.** The model does not read the culture result: Sepsis-3 requires the sample being taken, not growth. Therefore "contribution of the result delay" is 0 by definition, and this is checked by counterfactuals (result delayed by 72 h). What is measured is the contribution of all availability delays and whose record determined the moment of recognition.

## 1. Summary

| No. | Claim | Status |
| --- | --- | --- |
| K1 | Two models on one graph, shared observations | **Confirmed** |
| K2 | One observation is grounds of the inferences of two models | **Confirmed** |
| K3 | Confirmation by the future: the times of suspicion and onset are assigned retroactively | **Confirmed** |
| K4 | As-of-*t* view from a single run | **Confirmed** |
| K5 | Revision on real availability times | **Confirmed**: the contribution of availability is measured; the recognition delay comes from the definition, not from the data |
| K6 | "Unknown" ≠ "negative" for SOFA | **Confirmed** |
| K7 | Competing explanation: two hypotheses with grounds | **Confirmed** (5 cases) |
| K8 | Comparison with the baseline implementation and mimic-code | **Confirmed**: all discrepancies sorted into classes; effort: `reference/sepsis/EFFORT.md` |
| K9 | Traceability on the second model, Z4 log | **Confirmed**: violations are only log classes |

The gate of document 14 after R4 (K1, K3, K4, K8) is passed: all four are confirmed.

## 2. Conditions and tools

**Model and engine.**
- AKI model v2.5: `modelSha 513e8d312a64957b`.
- Sepsis record layer: `model/sepsis-records.bsl`, `0c11188dcf578923`.
- Sepsis model v1: `model/sepsis.bsl`, `787200add34ed3d3`.
- Parameters: `model/sepsis-init.bsl`, `881234731df33ca6`.
- Engine `eventflow-core` `b36a4751` (Let), build of 19 November.
- MIMIC demo stream v3: 56 973 records, 257 admissions.

**Replayer** (extended in R4; an ordinary run does not change):
- in the export every event has `deletedAt`: the number of the commit in which it was revoked or replaced. The engine remembers whether an event is deleted, but not when;
- `--cuts <file>`: runs of the stream truncated at *t*: records with availability ≤ *t*, clock up to *t*. This is the reference for K4.

**Scripts** (`eval/`; model profile: `eval/profiles/sepsis.cjs`):

| Script | Claims |
| --- | --- |
| `bench/fingerprint.cjs check … --ignore-models <sepsis models>` | K1: non-interference by the AKI fingerprint |
| `eval/plural.cjs <exports>` | K1: no duplicate records and no inferences on other models' records; K2 |
| `eval/sepsis-reference.cjs <exports>` | K3, K8: comparison of model, baseline implementation and mimic-code with discrepancy classes |
| `eval/timescales.cjs <ordinary> <oracle> --profile eval/profiles/sepsis.cjs` | K3: clinical time does not depend on feed order |
| `eval/slice.cjs cuts / check` | K4 |
| `eval/sepsis-delay.cjs <ordinary> <oracle>` | K5: contribution of availability and the trigger record |
| `eval/sepsis-variants.cjs make / report` + `eval/counterfactual.cjs … --profile eval/profiles/sepsis.cjs` | K3, K5: counterfactuals on stream edits; traceability of differences |
| `eval/sepsis-unknown.cjs <exports>` | K6, K7 |
| `eval/structure.cjs <exports> --profile eval/profiles/sepsis.cjs` | K9 |

**Runs** (from the root of the working copy; `S` is the v3 stream of the main working copy, `W` the three files of the sepsis model):

```bash
S=../../../data/mimic-iv-demo/stream-v3/stream.jsonl
```

```bash
W="--with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl"
```

| Run | Command | Time, 8 processes |
| --- | --- | --- |
| Ordinary, 257 admissions (R3) | `replay.cjs --stream $S $W --out out/r3/v1` | 1309 s |
| Oracle | `… --oracle --out out/r4/oracle` | 4506 s |
| K4: 20 full admissions and 200 truncations | `… --patients … --out out/r4/k4-full`; `… --cuts out/r4/cuts.json --out out/r4/k4-cut` | 208 s; 1081 s |
| Counterfactuals: 38 variants of 10 admissions | `sepsis-variants.cjs make out/r3/v1 $S out/r4/cf`; `replay.cjs --stream out/r4/cf/stream.jsonl $W --out out/r4/cf-run` | 196 s |
| `bench/` with the sepsis model | `node bench/run.cjs --label v2.5-sepsis-k1 --jobs 8 -- $W` | 73 s, 172 s, 26 s |

Times are from parallel runs on the same machine, so they are not valid as a speed measurement. The speed measurement is R3 (1309 s).

## 3. Results

### K1. Confirmed

| Check | Result |
| --- | --- |
| AKI inferences alongside sepsis against the AKI fingerprint on MIMIC demo (`eval/fingerprints/mimic-demo-v2.5-7ebc63a9.json`, without events of the sepsis models) | `final 0, history 0`; AKI model events 280 180 in both |
| The same on `bench/` (`mimic-s`, `train-s`, `mimic-long`; stream v2 without sepsis records) against `v2.5-engb36a` | `final 0, history 0` on all three; AKI model events 10 068, 14 710 and 2 651 in both; deviations and "future" 0 (`bench/out/v2.5-sepsis-k1`) |
| feed records created more than once; repeated record values | 0 of 52 184; 0 |
| Sepsis model inferences on AKI model records | 0 |

The sepsis model adds properties only to its own records (antibiotic and others). It reads creatinine and urine output records through its own relations.

### K2. Confirmed

Of 87 sepsis cases, 48 have a renal component ≥ 1.
- **38 with an AKI case:** all have an observation shared with the grounds of the AKI case. Creatinine is shared in 38, urine output in 10. The `Cause` of the renal score reaches the shared observation in all 38; shared observations: from 1 to 10.
- **10 without an AKI case:** in all of them the worst creatinine is grounds of the AKI model's inferences on the record itself.
- **An AKI model inference at the input of the sepsis model:** 12 renal scores read `uo24h` of the AKI model (hourly urine output per kg).

### K3. Confirmed

Suspicion is an inference on the antibiotic record. Its time (the earlier element of the pair) is assigned retroactively, and the moment of recognition `suspicionRecognizedAt` is the clock at the moment of the inference.

| Check | Result |
| --- | --- |
| Recognised no earlier than the availability of both elements of the pair (suspicion and sepsis; profile, `structure.cjs`) | 0 violations on 87 cases |
| Suspicion time against the baseline implementation (≈ mimic-code) | Pair on both sides: 770 antibiotics; model only: 0; baseline implementation only: 1 (`cx:date_only`). Time matched in 726; 44 are `cx:date_only` |
| Clinical time does not depend on feed order (oracle, `timescales.cjs`) | Violations 0. The set of cases, `sepsisOnsetAt`, `suspicionAt` and the SOFA window match in all 87 cases; `sepsisRecognizedAt` is nowhere earlier than in the oracle. Of the sepsis inferences, feed order changes only the choice of grounds among equal values: `baseLiverObservation` on 10 antibiotics of one patient (`MinBy` by score with several observations of score 0; the score is the same). This is the same as `baselineObservation` for AKI in Z7 |
| Counterfactuals: remove the culture of the pair (10), move the antibiotic out of the window (10) | Sepsis disappeared in 3 + 5, onset shifted in 4 + 1, only the moment of recognition shifted in 2 + 3, no change in 1 + 1: the pair moved to another culture or antibiotic. The onset pair stayed the same in none of the variants |

**Discrepancy classes against the baseline implementation:**
- `cx:date_only`: the culture is recorded with a date only (midnight, 6 % of cultures). The model takes the earliest culture by time, while the baseline implementation (mimic-code) compares by day and prefers a culture with an exact time. This is a difference of definitions, not of implementation.

### K4. Confirmed

200 views: 20 admissions × 10 time points *t*, evenly in [admission, discharge + 48 h]. The views contain 697 078 events recorded by *t* and 655 509 current ones, of which 106 016 are engine inferences.

**Differences from the view built from the truncated stream: 0.** Compared:
- the set of recorded events;
- which events are current at *t*;
- which are revoked by *t*.

What the view shows:
- at *t* there is sepsis: 164 views; suspicion only: 7; neither: 29;
- in 6 views the decisive inference current at *t* is revised later, and the view shows the earlier one.

The cost on the BSL side:
- the view is a filter of ≈ 10 lines on recording time and revocation;
- one field was added to the export.

In the baseline implementation the view is a full recomputation for each *t* (55 s for all admission time points of 257 admissions) or a bitemporal table of inferences from a single pass (`reference/sepsis/bitemporal.py`, Ph2 of document 17, 22 November). The table takes 7.9 s. At 22 621 time points it matched the full recomputation, and 257 `as_of` views matched the snapshots. The table itself with the view is about 30 lines. What costs more is its incremental maintenance: about 160 lines of the pass and of the affectedness rules, and the affectedness rules repeat the windows of the SOFA rules; their correctness rests on comparison with the full recomputation. In BSL this part is done by the engine (`EFFORT.md`, stage 3).

### K5. Confirmed

| Check | Result |
| --- | --- |
| Feeds earlier than availability (`check-export`, ordinary run) | 0 |
| Recognition delay from clinical onset (`sepsisRecognizedAt − sepsisOnsetAt`) | Median 9.9 h, p90 45.1 h, maximum 69.7 h. In the oracle: 9.0 / 45.1 / 69.7 h |
| Contribution of availability (ordinary − oracle) | Median 0 h, p90 0.3 h, maximum 3.1 h; zero in 69 of 87. Earlier than the oracle: 0 |
| Recognition trigger record: records fed at the moment of recognition (`eval/sepsis-delay.cjs`) | Antibiotic in 64 of 87 cases. In 25 of them the same prescription record of the AKI model (`Model Nephrotoxic`) is fed at the same time: one `prescriptions` record works for both models. In the other 23: the measurement that brought the SOFA increase to 2: SBP 7, PaO₂ / FiO₂ 5, culture sampling 4, platelets 3, bilirubin with creatinine 2, vasopressor 1, GCS 1 Availability delay of the trigger record: median 0 h, p90 0.5 h, maximum 4.2 h. The culture result was never the trigger |
| Counterfactuals: the culture result of the pair is available 72 h later (10 variants) | No change in inferences in 10 of 10: the model does not read the result |
| Counterfactuals: the worst observation of the component with the highest score is available 24 h later (8 variants) | Onset the same in all 8. Moment of recognition later by 20.4 h and 7.0 h in 2 variants; in 6, no change (the criterion was already met by other components). Recognition earlier: 0 |

**What this means for G4 on real data.** In MIMIC demo availability delays hardly affect the moment of sepsis recognition: tests and measurements arrive within an hour. The median 9–10 h delay comes from the Sepsis-3 definition itself. The suspicion time is the earlier element of the pair, most often the culture. The inference becomes possible only when the second element arrives, the antibiotic prescribed later, that is, with confirmation by the future (K3). The real delay that a course model sees is clinical, not a data delay. Retrospective SQL does not show it at all: it has a single suspicion time.

### K6. Confirmed

770 suspicions × 6 components = 4620 components:
- 3200: a value with a grounds relation in `Cause`;
- 1420: "not assessable" (`sofaUnknown`).

Baseline score:
- 1358: measured (through a grounds relation);
- 1059: "assumed 0" and flagged (`baselineAssumed`);
- 2203: no assumption needed (score in the window is 0 or not assessable).

Violations 0. In 222 scores `Cause` holds the earlier, replaced relation: this is class 3 of the Z4 log (below); grounds are present.

**How the model differs from mimic-code:**
- 79 of 87 sepsis inferences rest on the "baseline zero" assumption (`dependsOnAssumedBaseline`): the increase over the components with a measured baseline score is less than 2. In mimic-code the same assumption applies silently.
- Suspicion statuses: `met` 502, `notAssessable` 268, `notMet` 0. The model never makes the inference "no sepsis".
- Of 72 suspicions in the ICU with `notAssessable`, the baseline implementation, following mimic-code conventions, says "no sepsis" in 56. These are exactly the "unknown = normal" inferences that the model does not make.

### K7. Confirmed (5 cases)

| Case | Renal increase | Increase without kidneys | `sepsisWithoutRenal` |
| --- | --- | --- | --- |
| M22987108 | 3 | 14 | yes |
| M27487226 | 2 | 4 | yes |
| M28662225, M28861356, M28872262 | 0 | 10, 2, 5 | — (kidneys gave no increase) |

In all 5:
- `sepsisOnsetAt` and `renalAlternative` are current at the same time; neither hypothesis revoked the other;
- the `Cause` of `renalAlternative` reaches the `onsetAt` of the AKI case;
- `sepsisWithoutRenal` is an inference with grounds.

There is no case on demo where sepsis rests only on the kidneys with an AKI that began earlier. The mechanism is checked; the clinically interesting case is not.

*After the stage (22 November, sepsis v1.3, Ph10 of document 17):* the second hypothesis is only an AKI that had not ended by the start of the SOFA window, and the model chooses between the hypotheses by order in time (`renalAttribution`, grounds in `Cause`). Of the 5 cases in the table, the second hypothesis remained for M22987108 and M28662225; for M27487226, M28861356, M28872262 the AKI ended before the window. Document 16, Sec. 6b.

### K8. Confirmed

**Sepsis per admission:**

| Model / baseline implementation / mimic-code | Admissions |
| --- | --- |
| + / + / + | 55 |
| + / + / − | 1 (M29295881: discrepancy of the baseline implementation with mimic-code due to data, R2; on aligned data the baseline implementation also says "no") |
| + / − / − | 31 |
| − / − / − | 170 |
| − / + or − / − / + | 0 |

**Discrepancy classes of the model against the baseline implementation**: none unexplained:

| What | Class | How many |
| --- | --- | --- |
| Sepsis in the model only | `def:icu_only`: suspicion outside the ICU; the baseline implementation and mimic-code assess sepsis only for antibiotics started in the ICU | 29 |
| | `def:icu_grid`: antibiotic in the ICU, but the SOFA window (from the early culture) lies entirely before ICU admission; the baseline implementation and mimic-code compute SOFA only over the hours of the stay | 2 |
| Sepsis in the baseline implementation only | — | 0 |
| Sepsis onset (matched in 48 of 56) | `cx:date_only` | 4 |
| | `def:icu_only`: the model's early suspicion outside the ICU | 4 |
| Suspicion time (matched in 726 of 770) | `cx:date_only` | 44 |

All classes are differences of definitions that the model introduces deliberately (document 14, "Result of R3"), or a data class. The comparison found no model defects.

**Effort**: `reference/sepsis/EFFORT.md`:

| Property | Python (baseline implementation) | BSL |
| --- | --- | --- |
| Retrospective core with grounds | ≈ 455 lines (stream reading, SOFA, Sepsis-3) | ≈ 405 lines of model (declarations and rules) |
| As-of-*t* view, moment of recognition (K4) | ≈ 95 lines, full recomputation for each *t* (55 s against 1 s). A bitemporal table from a single pass: ≈ 190 lines, 7.9 s; of these, the affectedness rules are ≈ 27, a second description of the rule windows | Feed in `availableAt` order and the clock are part of the replayer; the view is ≈ 10 lines of filter and the `deletedAt` field |
| Revision and its grounds (K5) | Comparison of snapshots; no trail of inferences | A new event with `Cause`; the earlier one in history |
| Second model on the same observations (K1, K2) | A shared loader; no shared grounds | A package on the same graph; shared grounds are read from `Cause` |

Line counts are only roughly comparable: the definitions on the two sides differ, and the code is written by one agent.

### K9. Confirmed: violations are only log classes

`structure.cjs --profile eval/profiles/sepsis.cjs`:

| Set | Cases | Violations outside the log |
| --- | --- | --- |
| Ordinary run | 87 | 0 |
| Oracle | 87 | 0 |
| Counterfactuals, 38 variants | 30 | 0 |

**The Z4 log on the second model** (ordinary run / variants):

| Class | How many | What |
| --- | --- | --- |
| 1. Grounds in `Condition` | 87 / 30 | Birth of a sepsis case (as for AKI). In the counterfactuals the same class covers 26 differences: `sepsisLabel`, `openSepsis`, `inIcu` |
| 2. Inference from absence (empty `Cause`) | `ventilated = 0` 252 / 12; `renalDelta = 0` / 2; in the counterfactuals, 1 difference (`renalDelta`) | No ventilation at the time of the gas, no renal data |
| 3. Grounds changed while the value stayed the same (Ye2) | 166 / 43 | The worst observation in the window changed to another with the same score: `sofaCoag ← worstPlatelets` 111 / 37 and others. In K6 the same class covers 222 scores |

**Counterfactuals:**
- 315 differences in current inferences; 288 are traceable to the changed record;
- 49 decisive inferences changed, and all 49 show a change of grounds.

The stage 1 script `eval/counterfactual.cjs` was extended for this. The transition value in sepsis is a time, not a stage, therefore:
- a difference on the side of the variant where the deleted record is absent is traced through the property that depended on it on the other side (14 differences);
- a change of grounds is also visible through the individual the relation points to (sepsis onset → antibiotic → culture of the pair);
- inferences with grounds in `Condition` (profile, `conditionGrounded`) belong to class 1.

For the AKI model the `conditionGrounded` field is not set, and the other changes only add tracing paths, so its Z6 result will not get worse.

**For the decision on Ye1 / Ye2** (R5) the second model gave:
- class 3 is more frequent than for AKI. Picking the worst of a series in a window is a typical SOFA technique, and the score depends not on the observation itself but on its class;
- class 1 is broader than case birth: any inference with a `Condition` (in the sepsis model this is `inIcu`).

## 4. Findings outside the claims

- **AKI in the oracle on real data.** In the MIMIC demo oracle run, the AKI case onset differs in 3 admissions; in one of them (M21101111) the case exists only in the oracle. The cause is weight. A weight record in MIMIC is entered later than the measurement. In the oracle it is available at once, and urine output per kg is computed from it earlier: `stageUo` and the onset by urine output change. On the stage 1 synthetic data (Z7) this did not happen: there the weight arrived on time.

  By design this is correct: without a known weight, ml/kg/h cannot be computed. But it means that on real data the clinical time of AKI onset by urine output depends on the availability of weight. Question for R5: accept this as a property of the definition, or look for the weight retroactively. Related to M2 (`uoFrozen`) of document 13.
- **Ties in `MinBy` / `MaxBy`.** With several observations of equal value, the choice of grounds depends on feed order (sepsis: `baseLiverObservation`; AKI: `baselineObservation`, Z7). The value is the same. This is a relative of class 3 of the log: grounds are chosen among equals, and the model does not set the selection rule.
- **The stage 1 counterfactual script** could not handle transition values that are times (Sec. 3, K9). It was extended, keeping the Z6 result.

## 5. Outcome

All nine stage 2 claims are confirmed on MIMIC demo. The gate before the demonstration (K1, K3, K4, K8) is passed.

What the second model showed beyond stage 1:
- **Plurality works in one engine.** The sepsis model stands next to AKI, reads the same records and an AKI inference (`uo24h`, the case for K7), and does not change a single AKI inference.
- **One record is grounds of two models.** This is visible in `Cause`, not reconstructed from code: creatinine in 38 cases, the prescription of a nephrotoxic antibiotic at the moment of recognition in 25.
- **The as-of-*t* view is taken from a single run** with event-level precision: 200 views, 0 differences.
- **The definitions differ, and this is visible.** All discrepancies with mimic-code and the baseline implementation are sorted into classes, and each class is a difference of definitions: ICU only, hours of stay only, cultures with a date only. The model does not infer "no" where mimic-code silently substitutes 0 (56 suspicions in the ICU), and flags the assumption where a "yes" inference rests on it (79 of 87).
- **Confirmation by the future** is the main source of sepsis recognition delay on real data (median 9–10 h), while availability delays contribute less than 3 h.

The Z4 log remains open. On the second model there are the same three classes: class 3 occurs more often, class 1 is broader than case birth. The decision on Ye1 / Ye2 is in R5.
