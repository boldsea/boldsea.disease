# Stage 1 claims

*Translated from the Russian original, which is not published in this repository.*

*A closed list of what stage 1 confirms, and how it is checked*

Revision 2 · 19 November 2026 · check results — Sec. 5 · to [01-concept.md](01-concept.md), [02-implementation-in-bsl.md](02-implementation-in-bsl.md); replaces [03-poc-plan-and-resources.md](03-poc-plan-and-resources.md) as the working plan for steps 2–6

---

## 0. Frame

Stage 1 confirms the **mechanism**: the AKI course model executes over a stream of records, and its inferences have the properties claimed in the concept (01, Sec. 4.1, 4.4, 5.2). Clinical accuracy, demonstration and external presentation are not part of the stage.

The list is closed. The stage is complete when every claim has a status and a reference to its check:

- **confirmed** — the check passed on the stated data;
- **not confirmed** — the check failed; the cause is described at the level of a model rule or engine behaviour.

"Not confirmed" is also a stage result, not a reason to keep tuning. After that, the document "Stage 1 results and debts" is written.

## 1. Summary

| No. | Claim | Source in 01 | Status |
| --- | --- | --- | --- |
| Z1 | Execution over a stream in availability-time order, no look-ahead | 4.3, 5.2 | **Confirmed** |
| Z2 | A late result revises an inference with a new event; the past is not edited | 4.4 (P4), 4.3 | **Confirmed**; limitation — the model's `Immutable` properties (Sec. 5) |
| Z3 | A transition is an event with grounds; the stage is derived from transitions | 3.3, 4.4 | **Confirmed** |
| Z4 | Every inference is traceable to records and parameters | 4.1, 4.4, 5.2 | **Partially.** Two gaps: case birth and inferences from absence (Sec. 5) |
| Z5 | "Unknown" ≠ "negative" | 4.1, 4.4, G5 | **Confirmed** |
| Z6 | An inference depends on history, and the cause of a change is visible in the grounds | 1 (item 3), G3 | **Confirmed**, except for the same two classes as in Z4 |
| Z7 | The two time scales are separated | 4.3, G4 | **Confirmed** |
| Z8 | Records are assigned to episodes, including a repeat one | 4, G1 | **Confirmed** |
| Z9 | The implementation computes what is claimed | 5.4 ("protection against self-deception") | **Confirmed**: no model errors found, discrepancies are definitions |
| Z10 | Execution fits in a time usable for work | — (condition) | **Confirmed** |

Check results with numbers — Sec. 5.

## 2. Claims

### Z1. Execution over a stream without the future

- **Criterion.** No record is fed before `availableAt`. There are no rejected records.
- **Check.** `replayer/check-export.cjs` on all runs.
- **Status: confirmed.** Sets train 200, tune 100, test 200, counterfactuals 48, MIMIC demo v2 (257 admissions) — 0 violations (03, step 1). On the current engine (`7ebc63a9`, 16 November) — the short `bench/` sets without violations. Repeat on the model and engine on which checks Z3–Z9 pass.

### Z2. Retroactive revision

- **Criterion.** A result that became available later changes the case onset and the derived values. It changes them with new events: the previous values stay in the history.
- **Check.** `probe/late.cjs` (a late scr-3 shifts the onset), `probe/scrfreeze-late.cjs` (the creatinine window is revised without a freeze), probes D6 (`basis` of stage 3 `inferred` → `observed` after RRT start).
- **Status: confirmed by probes** (02, Sec. 9; 10). A separate check on the sets is not required: the number of revisions on the sets is material for Z7.

### Z3. Transition as an event

- **Criterion.** On the train set, for every case:
  - every stage is a separate nested `stage` event with `stageObservedAt`, `recognizedAt`, `basis` and a non-empty `Cause`;
  - `recognitionDelay ≥ 0` and `recognizedAt ≥ stageObservedAt` (error class F4);
  - a stage is not written without evidence (D4: no false transition "to 0");
  - the case has `onsetNotBefore` ≤ `onsetAt`.
- **Check.** Structural check of the exports (Sec. 4, script 1).
- **Status: confirmed** (Sec. 5).

### Z4. Traceability

- **Criterion.**
  1. Every event of actor `engine` has a non-empty `Cause` — or an empty `Cause` is explained by a model rule (inference from absence of data, a constant).
  2. The `Cause` closure from any case inference (`stage`, `onsetAt`, `resolvedAt`, `rec*`) reaches `feed` records and `AKI Settings` parameters, and only them.
  3. Every inference names its model (the event's `model`).
  4. A selection from a series (baseline, 48 h minimum, weight, onset) is named by an explicit relation to the selected observation (validator rule 7).
- **What is already visible.** In the `mimic-long` export on the current engine there are 20 `engine` events without `Cause`: `missing` — 12, `assessment` — 6, `episodeStatus` — 1, `basis` — 1. To be analysed: is this a legitimate inference from absence or a lost grounds.
- **Deciding cause.** The decisive grounds are expressed by explicit model relations. This is part of the model, not a workaround. Automatic extraction of the deciding cause into `Cause` (package D) is not part of the stage; it is a debt.
- **Check.** Script 1.
- **Status: partially** (Sec. 5; outcome — documents 13, 16, 21).

### Z5. "Unknown" ≠ "negative"

- **Criterion.** The expectation is derived from the stream itself, without the generator's truth. Creatinine has two criteria: ratio to baseline (`ratio`) and rise over 48 h (`absRiseMet`).
  - No data for either criterion — `assessment = notAssessable`, `missing = baseline, prior48h`, `stageScr` is not written.
  - Data for only one — `assessment = partial`, `missing` names the missing criterion. The stage, including 0, refers only to the assessed criterion, and this is visible from `assessment`.
  - Data for both — `complete`, `missing` is empty.
  - No observation gets an `assessment` that contradicts the data available at the time of the observation.
  - Urine output: no body weight — no urine-output stage is set, `missing` contains `weight`. After the weight waiting horizon — recommendation `recMeasureWeight`.
- **Check.** Script 2: from the train stream — which data were available at the time of each observation; from the export — what the model produced.
- **Status.** Confirmed at step 0 on three patients (04; 02, Sec. 9). On the set — to be checked.

### Z6. Dependence on history

- **Criterion** (locality of change). On each "original history — counterfactual variant" pair:
  1. every difference in inferences is traceable via `Cause` to the changed record;
  2. an inference whose `Cause` closure does not contain the changed record does not change;
  3. where an inference changed, the change of grounds is visible in a relation (`baselineObservation`, `priorMinObservation`, `onsetObservation` etc.).

  Expert expectations for the pairs are not needed for this criterion: it checks the mechanism, not clinical correctness.
- **Data.** `generator/out/counterfactual.jsonl`: 48 variants on 30 patients of the test set (`drop_early` — 20, `shift_early` — 17, `add_history` — 11), description of the changes — `counterfactual_variants.json`.
- **Firewall.** The original histories of these 30 patients are taken from `stream_test.jsonl`. Inferences are compared only with each other — not with the reference implementation or the generator's truth. The other 170 patients of the test set and the whole tune set are not run.
- **Check.** Script 3.
- **Status: confirmed**, except for two classes (Sec. 5).

### Z7. Two time scales

- **Criterion.** On the train set, normal run against the oracle run (`--oracle`, `availableAt := observedAt`):
  - `stageObservedAt` and `onsetAt` coincide: clinical time does not depend on availability;
  - `recognizedAt` in the normal run is not earlier than in the oracle run; the difference is the contribution of the availability delay;
  - differences not explained by the availability delay are analysed.

  The result is delay distributions, without a threshold.
- **Check.** Script 4.
- **Status: confirmed** (Sec. 5).

### Z8. Assignment and episodes

- **Criterion** (structural, without a reference implementation), on the train set:
  - episodes of one patient do not overlap;
  - a repeat case (N2…) starts later than the previous one's `resolvedAt`;
  - an observation is not part of the evidence of two episodes of one model;
  - a positive observation (stage ≥ 1) within an episode's interval is part of its evidence;
  - assignment is counted by the first appearance of the observation in a relation (D11).
- **Check.** Script 1.
- **Status: confirmed (Sec. 5).** A substantive check of assignment (competing processes, one observation — two regimes) — stage 2.

### Z9. The implementation computes what is claimed

- **Criterion.** On the train set the model is compared with the prospective reference implementation `reference/` under the same `baselinePolicy`: maximum stage, number of episodes, times of the first transition. Each discrepancy is assigned to one of the classes: model error / different definition / reference implementation error. There is no threshold: the goal is to find implementation errors, not to measure accuracy.
- **Check.** Script 5.
- **Status: confirmed** (Sec. 5).

### Z10. Execution time

- **Criterion.** The short `bench/` sets run in minutes; a long admission — seconds.
- **Status: confirmed.** 20.6 / 48.9 / 5.5 s (`mimic-s` / `train-s` / `mimic-long`, document 10, `v2.5-eng435`). Further speed is a debt, not a stage condition.

## 3. Not part of stage 1

### Accepted by engine design

- **Binding of an inference to a model.** Every event has `model`. A model is events of the graph; editing it does not require a stop. A subtlety for the debts document: in the export `model` is the model name; the revision is determined by `modelSha` in the run metadata. How two revisions of one model are distinguished within one graph — check with a short probe when needed.
- **Three-valued logic**, `⊥`, non-strict access — D-182, checked at step 0.

### Stage 2

- **Plurality of models and multiple assignment:** one observation is evidence of two regimes (01, Sec. 3.4). The first probe of stage 2. Fallback — two engines on one graph.
- **Competing explanations.**
- **Advantage over competitors** — comparison with the baseline implementation.

### Demonstration, justification, clinic

- Readability of the model by a clinician; the LLM + expert construction protocol, filling `RuleSource`, G6.
- The actor of the case header (E6 / D-159).
- Visualisation of chains in the UI (T8), stand update.
- Stage kappa (G2), onset assessment against the generator's truth (G7), MIMIC reconciliation by discrepancy classes.
- The clinician's signature under the step 1 answers.

## 4. Conditions and tools

**Model and engine.** Checks Z3–Z9 run on one fixed "model + engine" pair. If trivial debt fixes are made before the checks (for example, removing `uoFrozen`/`recalcHorizon`), the fix must give `final 0, history 0` on `bench/` against v2.5. A caveat about `uoFrozen`: not only speed depends on it, but also the absence horizon in `recMeasureWeight` (F5: "no weight" is inferred only for frozen hours). The freeze can be removed only together with replacing this horizon with an explicit parameter, so the fix is not quite trivial.

**Data.**

| Set | Where it is used |
| --- | --- |
| train (200) | Z3, Z4, Z5, Z7, Z8, Z9 |
| 30 test patients and their 48 variants | Only Z6 |
| tune, the rest of test, generator truth | Not used |
| MIMIC demo v2 | Z1 (repeat), Z4 on real data — optional |

**Scripts** (directory `eval/`, they read the replayer's exports; common export parsing — `eval/lib.cjs`). The AKI model vocabulary is in the profile `eval/profiles/aki.cjs`. Scripts 1, 3 and 4 are generic: for another model its profile is written and passed via `--profile`. Scripts 2 and 5 check the AKI definitions.

| No. | Script | Claims |
| --- | --- | --- |
| 1 | `eval/structure.cjs <exports> [--json file]` | Z3, Z4, Z8; log of Z4 failures by three classes (document 13, Sec. 2) |
| 2 | `eval/unknown.cjs <exports> <stream>` | Z5 |
| 3 | `eval/counterfactual.cjs <original exports> <variant exports> <counterfactual_variants.json>` | Z6 |
| 4 | `eval/timescales.cjs <normal-run exports> <oracle-run exports>` | Z7 |
| 5 | `eval/reference.cjs <exports> <reference dir>` | Z9 |

Exit code 1 — there are violations of hard criteria. "Observations for analysis" are material, not an error.

**Runs** (from the project root; `G` — `generator/out` of the main working copy; `boldsea.loc` is also found from a `.claude/worktrees/` working copy, `BOLDSEA_ROOT` — only for another engine):

```bash
node replayer/replay.cjs --stream $G/stream_train.jsonl --out out/eval/train --jobs 8
```

```bash
node replayer/replay.cjs --stream $G/stream_train.jsonl --out out/eval/train-oracle --oracle --jobs 8
```

```bash
node replayer/replay.cjs --stream out/eval/cf-base.jsonl --out out/eval/cf-base --jobs 8
```

```bash
node replayer/replay.cjs --stream $G/counterfactual.jsonl --out out/eval/cf-var --jobs 8
```

```bash
reference/.venv/bin/python -m reference --stream $G/stream_train.jsonl --variant prospective --policy min7d --out out/eval/ref-train
```

`out/eval/cf-base.jsonl` — the records of the 30 original counterfactual patients, selected from `stream_test.jsonl` by `basePatient` from `counterfactual_variants.json`.

**Baseline exports** — `out/eval/` (outside git): model v2.5 (`modelSha 513e8d312a64957b`), engine `7ebc63a9` (build of 16 November). Their fingerprints are kept in git, in `eval/fingerprints/v2.5-7ebc63a9.json`. After a model or engine change the run is checked against the fingerprint:

```bash
node bench/fingerprint.cjs check eval/fingerprints/v2.5-7ebc63a9.json train=out/eval/train train-oracle=out/eval/train-oracle cf-base=out/eval/cf-base cf-var=out/eval/cf-var
```

For details the exports and `bench/compare.cjs` are needed.

## 5. Check results (19 November 2026)

Model v2.5, engine `eventflow-core` `7ebc63a9` (includes D-186…D-189). Train run — 200 patients in 126 s in 8 processes.

### Z1. Confirmed

Train, the oracle run, 30 original and 48 counterfactual histories — 0 rejected records, 0 feeds before availability.

### Z2. Confirmed, with a limitation

Revisable properties are revised (probes, Z7). The limitation is properties marked `Immutable` in the model: `caseBaselineObservation`, `caseBaseline`, `lowerLimit`. They are fixed at case birth and are not revised by a late result.
- In 4 train cases `caseBaselineObservation` does not point to the first positive observation: an earlier one became positive later.
- In one of them (P0404) this gives a different `caseBaseline` (0.67 against 0.65 in the oracle), and `resolvedAt` is shifted by 23.5 h.

This is a model decision, not a property of the mechanism: a model fix.

### Z3. Confirmed

104 cases, 169 transitions. Every transition has `stageObservedAt`, `recognizedAt`, `basis`, `recognitionDelay` and a non-empty `Cause`. `recognitionDelay ≥ 0` and equals `recognizedAt − stageObservedAt`. There are no stage 0 transitions, `onsetNotBefore ≤ onsetAt` everywhere.

### Z4. Partially confirmed

Confirmed:
- the `Cause` closure of all 1508 current case inferences reaches `feed` records; the leaves are records, `AKI Settings` parameters and the clock;
- all engine events have `model`;
- a selection from a series is named by a relation everywhere, and the value coincides with the selected observation. The exception is the `Immutable` case P0404 (Z2).

**Gap 1 — case birth.** In all 104 cases the `Cause` closure of the event that gave birth to the case (`caseLabel` → `openCase` → case) contains no positive stage: the `Cause` of `caseLabel` is only `patient`. The condition "stage ≥ 1, no open case, later than the end of earlier ones" is written in `Condition`, and reads of conditions are not written into `Cause` (Pp4, D-184). The case stage is traceable to the evidence. But the main act of assignment — "the case was opened by this observation" — has no grounds in the graph.

**Gap 2 — inferences from absence.** An empty `Cause` for inferences made from the absence of data:

| Inference | Events (train) |
| --- | --- |
| `missing = weight` (urine output) | 1399 |
| `assessment = notAssessable`, `missing = baseline, prior48h` | 474 each |
| `episodeStatus = open` | 20 current, 84 in the history |
| `basis = inferred` | 18 current, 49 in the history |

The grounds for such inferences is an empty window (`n48h = 0`, `n7d = 0`, no weighing). It is read in `Condition` or yields an empty collection, and nothing gets into `Cause`. The concept (01, Sec. 3.4) requires the opposite: a "no" inference is admissible only with an explicit horizon and grounds.

**Observation — a stale `Cause` with an unchanged value.** If the grounds changed but the inference's value is the same, there is no new event, and `Cause` points to the previous grounds:
- `recReviewNephrotoxics ← stage` — 38;
- `recRRTEvaluation ← stage` — 30;
- `recRepeatScr ← lastScrAt` — 84, but here it is expected: the property is frozen after resolution;
- on MIMIC: `weightKg ← weightObservation` — 4: the weighing changed, the weight is the same.

The value is correct, but the grounds in the graph is not the current one.

### Z5. Confirmed

3286 creatinines: `complete` 2798, `partial` 14, `notAssessable` 474. All match the expectation derived from the stream; `missing` names what is missing. In 14 `partial` cases stage 0 is set, and it refers only to the assessed criterion. Over 10 794 urine-output hours there are no violations. `recMeasureWeight` is set in all 4 cases without weighings. Three urine-output hours remained without weight, because the weight arrived after the hour was frozen (`recalcHorizon`).

### Z6. Confirmed, except for two classes

48 pairs, each changed at least one inference, 821 differences in total.
- 788 are traceable via `Cause` to the changed record (AKI v2.5; on v2.10 — 792, document 16, Sec. 6c).
- 29 (`missing`) are not traceable: inference from absence, Z4 gap 2.
- 4 in one pair (P0106~cf1: shifting an early creatinine makes scr-4 positive, and a case appears) are not traceable: case birth, Z4 gap 1.

147 decisive inferences changed (observation stage, baseline, 48 h minimum, onset, case stage). For all 147 the change of grounds is visible: the relation changed, the selected record itself was changed, or the number of values in the window changed.

### Z7. Confirmed

169 transitions in 104 cases. `stageObservedAt`, `onsetAt`, `onsetNotBefore`, the case composition and the stages coincide with the oracle run. The exception is P0404 (Z2).
- `recognizedAt` is nowhere earlier than in the oracle run.
- Availability contribution: median 0 h, 90th percentile 3.4 h, maximum 29.0 h; zero for 51 % of transitions.
- `recognitionDelay`: in the normal run median 1.55 h, 90th percentile 3.7 h; in the oracle run — 0 everywhere.

The remaining differences depend on the feed order, by design:
- which positive observation gave birth to the case;
- the `Immutable` selection of the onset (Z2);
- `MinBy` by value with equal values: `baselineObservation`, `priorMinObservation` for 2 observations. The value is the same, a different observation is selected — "first on a tie" by recording order.

### Z8. Confirmed

104 cases, 11 repeat episodes:
- episodes do not overlap;
- a repeat one starts after the previous one's `resolvedAt`, `lowerLimit` equals it;
- an observation is not part of two episodes;
- creatinine and abnormal urine-output hours within the case interval are assigned;
- there are no positive observations after admission outside cases.

History noise of evidence relations (D11) — 147 deleted events.

### Z9. Confirmed: no model errors found

Against the prospective reference implementation on train (`min7d`):
- the maximum stage matched for 200 of 200 (0/1/2/3: 107/46/27/20);
- the number of episodes — for 199;
- episode onset — without error;
- time of the first transition — maximum 0.62 h.

52 discrepancies in episode resolution. All are assigned to the "different definition" class (Ss7.2):
- **46** — the reference implementation ends the episode on a value that the model still considers abnormal (creatinine > `resolutionFactor` × the case baseline, F2/F10);
- **6** — from a quick look at the dump (not checked in more detail): a different form of the end criterion at a high baseline (P0311, P0347, P0132), end while RRT continues (P0154, P0368), holding without abnormalities and a split into two episodes (P0472).

### Z10. Confirmed

Train — 126 s in 8 processes, the short `bench/` sets — seconds.

### Stage outcome

The mechanism is confirmed for all claims except traceability in two classes of inferences. Both gaps have one nature: **grounds checked in a condition or from an empty window do not get into `Cause`**. This diverges from two statements of the concept:
- "every inference is an event with references to the records that caused it" (01, Sec. 4);
- "the absence of an event is an inference with an explicit horizon and grounds" (01, Sec. 3.4).

A solution is possible at two levels:
- **model** — read the condition in the value expression (for example, `caseLabel` from `stageScr`), create explicit relations to the window;
- **engine** — a field for condition reads (package D, question 2 to the architect in 06 and 10).

The decision on where the grounds of a condition should live is the only item of the stage that concerns the concept rather than technique. **The decision is postponed (19 November):** the defect does not hinder stage 2; failure cases accumulate on the new model — [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md), Sec. 2. The rest are debts in the same place.
