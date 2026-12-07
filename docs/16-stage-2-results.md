# Stage 2 results

*Translated from the Russian original, which is not published in this repository.*

*What the second stage confirmed, the decision on the traceability gap (Ye1 / Ye2) based on the material of two models, and the current list of debts: for internal use, not for presentation*

Revision 1 · 20 November 2026 (extended until 26 November; current state: document 22) · to [15-stage-2-claims.md](15-stage-2-claims.md) (claims and check results), [14-stage-2-plan.md](14-stage-2-plan.md), [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md). The list of debts in Sec. 5 replaces Sec. 3–7 of document 13 as the current one

---

## 1. Result of the stage

The second stage checked what the first did not touch: two models on the same observations, a competing explanation, confirmation by the future, real availability times, comparison with a baseline implementation. The case is sepsis (Sepsis-3) next to AKI on the MIMIC demo.

**Confirmed:** all nine claims (document 15). Sepsis model v1, AKI model v2.5, engine `b36a4751`:
- **K1.** Two models in one engine: the AKI inferences did not change (`final 0, history 0` on the MIMIC demo and `bench/`). The fallback (two engines) was not needed.
- **K2.** One write is the grounds of inferences of two models; this is visible in `Cause`.
- **K3.** The time of suspicion and of sepsis onset is assigned retroactively. It does not depend on the feed order, and recognition is not earlier than the second element of the pair.
- **K4.** The as-of-*t* view from one run: 200 views, 0 differences.
- **K5.** On the MIMIC demo the recognition delay comes from the definition (confirmation by the future, median 9–10 h), not from the data (less than 3 h).
- **K6.** "Unknown" ≠ "negative" for SOFA. The model makes no "no" inference where mimic-code substitutes 0, and marks the "baseline zero" assumption (79 of 87 sepsis inferences).
- **K7.** A competing explanation: two hypotheses with grounds (5 cases).
- **K8.** All discrepancies with the Python baseline and mimic-code are analysed by classes of definitions.
- **K9.** Traceability violations: only the three classes of the Z4 journal.

**What the stage added to the first:**
- **The mechanism is not tied to one model.** The profile `eval/profiles/sepsis.cjs` connected the second model to the common checks without changing their logic. Two refinements were needed: counterfactuals for a transition whose value is a time, and the `Condition` class in the profile.
- **A BSL model from the text of the definitions** (R3): 439 lines. Defects were found by the validator and the structural check, not by comparison with the reference implementation.
- **What is hard for a baseline implementation:** the view at *t* and revision. Checked by measurement, not claimed: `reference/sepsis/EFFORT.md`.

**What the stage did not show**, and what was out of scope:
- clinical validity;
- a case where sepsis rests only on the kidneys with an AKI that started earlier (not present in the demo, K7);
- revision of sepsis onset by a late suspicion: `onsetSuspicion` did not change for any case. Revisions exist, but within SOFA components and in AKI onset (K4: 6 views of 200).

## 2. The Z4 journal on two models

`eval/structure.cjs` by the profile of each model. Class 2 is counted over all engine events with an empty `Cause`, so in a run of two models it is shared.

| Class | AKI, train (stage 1) | AKI, MIMIC demo | Sepsis, MIMIC demo |
| --- | --- | --- | --- |
| 1. Grounds in `Condition` | 104 of 104 births | 136 of 136 births | 87 of 87 births; in the counterfactuals also `inIcu` |
| 2. Inference from absence | 2859 | 2844 | 291 |
| 3. Grounds changed with the value unchanged | 71 (+84 expected) | 119 (+86 expected) | 166 |

**Class 1 is the same in both models.** Case birth checks in `Condition` the stage (AKI) or the status (sepsis) and the absence of an open case. Reads of `Condition` do not go into `Cause` (D-184).

The second model showed two new facts:
- class 1 is wider than birth: any inference with a substantive `Condition` (`inIcu`: "there is a suspicion");
- in the counterfactuals class 1 gives untraceable differences (26 of 315).

**Class 2: three kinds:**
- inference on a write: `missing`, `assessment = notAssessable` for creatinine, `ventilated = 0` for a blood gas, `missing = weight` for urine output;
- inference on an antibiotic: `renalDelta = 0`, `sofaUnknown`;
- inference on a case: `episodeStatus = open`, `basis = inferred`.

All kinds work the same way: the expression reads an undefined property or an empty collection, and there turns out to be nothing to read. An inference on a write, however, rests on the write itself (the base of the event), and the feed write is in the chain. What is missing is the answer to "what was searched for and not found": the window and the parameters.

**Class 3 is more frequent for sepsis.** The choice of the worst of a series in a SOFA window often switches to an observation with the same score (`sofaCoag ← worstPlatelets` 111). For AKI: recommendations that do not change when the stage changes (`recRRTEvaluation ← stage` 39), and weight (`weightKg ← weightObservation` 30).

In all cases with a "value / grounds relation" pair, the value matches the choice by the current relation: there are no Z4.4 violations in either model. Pairs with an explicit reference to the selected observation keep their previous `Cause`. The current relation is correct.

## 3. Probe of workarounds in the model

`probe/journal/make.cjs` applies edits to copies of the models. The models themselves were not edited.

| Class | Edit | Places |
| --- | --- | --- |
| 1 | The stage or status check moves from `Condition` into the value expression: `Condition: <no case>`; `SetValue: <stage ≥ 1> ? <label> : undefined`. Reads of `SetValue` go into `Cause` | AKI 2 (`caseLabel` on creatinine and on urine output), sepsis 1 (`sepsisLabel`) |
| 2 | Into the expression of an inference from absence, a read of the time of the write itself: `IsUndefined($$.observedAt) ? undefined : X` | AKI 2 (`assessment`, `missing` for creatinine), sepsis 1 (`ventilated`) |

**Result:**

| Check | Result |
| --- | --- |
| Values: AKI on `bench/` against `v2.5-engb36a` | `final 0, history 0` on three sets; the same number of model events |
| Values: AKI + sepsis on 20 MIMIC admissions (the K4 set) against the same without the edits | `final 0, history 0`; 36,278 events in both |
| Class 1 | 34 → 0. The birth of AKI and sepsis is traced to `stageScr` / `stageUo` / `sepsisStatus` and through them to the writes |
| Class 2 | 278 → 38. Remaining are the rules the probe did not touch: `missing = weight`, `episodeStatus`, `basis`, `renalDelta` |
| Cost | 6 expressions; no new properties or events. In the birth `Condition` only the one-time guard ("no case yet") remains; the stage or status check is in `SetValue` |

## 4. Decision on Ye1 / Ye2 (20 November)

The material of two models is enough. The decision is by class.

| Class | Decision | Why |
| --- | --- | --- |
| 1. Grounds in `Condition` (Ye1, the "condition" part) | **Model.** Rule: a check that depends on the inference of another rule (stage, status, suspicion) is written in `SetValue`. Only the guard stays in `Condition`: one-time occurrence ("no case yet") and the presence of the write's own data (`IsDefined($$.value)`). No engine change is needed. Apply to both models (M6) | The workaround gave `final 0, history 0` and closed the class completely in both models with 3 edits. The rule is simple, checkable by the validator and does not worsen readability |
| 2. Inference from absence (Ye1, the "empty collection" part) | **Engine, question narrowed.** The workaround in the model (reading `observedAt`) formally closes the class, but the grounds are then false. The write itself appears in `Cause`, while what was searched for is still not in it. The workaround is **not accepted**. Request to the engine (Ye1b): when a computation has an empty result, write into `Cause` the reads outside the candidates: window bounds (`$.sofaWindowStart`, `$.observedAt`), parameters (`@("… Settings")`), the clock. Until that exists, the reading rule: an inference from absence rests on its base (a write or a case), on the model rule and on the commit time ("by this moment there was none") | Absence has no grounds event. The honest grounds are where and up to what moment the search went, and only the query computation knows that. The "no case yet" guard from class 1 belongs here too |
| 3. Grounds changed with the value unchanged (Ye2) | **Neither model nor engine: a reading rule.** `Cause` is read by property: an event in `Cause` points to a property, and the grounds are its current value. The exception is `Immutable` properties: there the earlier grounds are the grounds. Implemented in the chain export (Aa1, R6). Ye2 as an engine task is closed | The value did not change, so the current inputs give the same value (that is how the engine works). For pairs this has been checked: there are no Z4.4 violations in either model. A new event on every shift of the grounds would add entries without a change of value to the history (166 + 119 on the demo) and blur Z2: history is the changes of values |

**What changes in the chain export (Aa1)**: rules for R6:
1. `Cause` by property → current value, except `Immutable`;
2. an inference with an empty `Cause` → base + model rule + commit time, marked "from absence";
3. nested properties of a transition → via the parent.

## 5. Debts after stage 2

The current list; it replaces Sec. 3–7 of document 13. Closed items are at the end of the section.

### Models

| No. | What | Source | Decision |
| --- | --- | --- | --- |
| M1 ✓ | `Immutable` on `caseBaselineObservation`, `caseBaseline`, `lowerLimit` blocks revision by a late result | Document 13 | **Done 21 November, AKI v2.7.** `Immutable` removed from `caseBaselineObservation` and `caseBaseline`. Kept on `lowerLimit`: its inputs, `resolvedAt` of past episodes and `admittedAt`, are themselves `Immutable`, so a late result does not shift it, and without `Immutable` the query would pick up `resolvedAt` of this and following episodes. Train: the grounds became the first positive observation in four cases (P0218, P0246, P0347, P0410); for P0404 the case baseline went 0.67 → 0.65 and the episode end is 23.5 h later, as in the oracle. MIMIC: one case grounds (M23052851); the structural check shows it as a revision with the value unchanged |
| M2 ✓ | `uoFrozen` / `recalcHorizon`: the horizon for `recMeasureWeight` | Document 13 | **Done 22 November, AKI v2.10, together with M7.** `uoFrozen` removed. The `recalcHorizon` horizon stays only in `recMeasureWeight`: "there is a urine output hour without a weight, available for longer than `recalcHorizon`, and there are no weighings". Validator rule 9 (windows over frequent series only with a freeze, ⚠7) was removed: after T-435 it is no slower without the freeze. M28258130: 136 s against 171, M20214994: 71 against 92; MIMIC as a whole: 637 s against 621 for v2.9 |
| M3 ✓ | Ties in `MinBy` / `MaxBy`: the choice of grounds among equals depends on the feed order. AKI: `baselineObservation`, `priorMinObservation`. Sepsis: `baseLiverObservation` | Z7; document 15, K3 | **Done 21 November, AKI v2.7, sepsis v1.2.** With equal values, the earlier observation; with equal time, by label. With equal keys the engine takes the first element in collection order; there is no composite key. So in AKI the collection is ordered with `OrderBy` by label and `observedAt`. In sepsis `OrderBy` doubled the run time (M22987108: 152 s against 76), so a composite key is used there: value × `tieScale` (10¹²) ± seconds from the window start. This was done for the worst-in-window and baseline scores; for `onsetSuspicion`, `OrderBy` by label and `startedAt`. No values changed anywhere. Train: the normal run matched the oracle run completely (previously 9 properties differed). MIMIC: 69 grounds changed (`baselineObservation` 44, `priorMinObservation` 15, `baseLiverObservation` 10), all to the oracle's choice. In AKI there are also ties in time: two creatinine rows with the same value and moment. Remainder: the sepsis composite key does not distinguish writes with the same value and time; on the seven admissions with K3 ties there are no such differences. **AKI v2.11 (25 November):** `OrderBy` in the creatinine windows woke the rule on earlier measurements with every new one, and the run took three times longer; it was replaced by a composite key, and equal writes (same value and moment) are distinguished by an explicit property `primaryCopy`. The choice rule is the same, values did not change (document 21, Sec. 9) |
| M4 ✓ | `RuleSource`: AKI 1 of 57 inferences, sepsis 7 of 122, the rules of the demonstration scenes (document 19, 21 November); none accepted by the expert | Validator | **Ph6 done 23 November:** a source on all 47 shown inferences: 31 guideline items, 16 model rules with a decision number; 57 of 135 in all. Not accepted by the expert; the other inferences have no source (see below) |
| M5 ✓ | AKI episode end against the reference implementation | Z9 | **Done 21 November, AKI v2.8.** This was not a clinical question: the expert decision Ss7.2 (document 07) already existed, it only had to be put into the model (document 17, Ph3). Instead of `resolutionFactor` = 1.25, a creatinine is a deviation while the stage 1 criterion against the case baseline holds (not less than `ratio1` × baseline or baseline + `absRise`) or it is positive itself [F10]. Creatinine on RRT is not counted (new property `onRrt`); the end of RRT is also a deviation, so the hold starts no earlier than the end of RRT. The rule is written from the text of the decision, not from the code of the reference implementation. Train against the reference implementation: episode end discrepancies 52 → 1, the number of episodes matched in 200 of 200 (was 199; P0472 has two episodes, as in the reference implementation). The oracle run matched the reference implementation completely. The remaining discrepancy is a new debt M9. MIMIC: `resolvedAt` changed in 11 cases, sepsis inferences not affected, no structure violations. Time: train 180 s against 168 (+7 %); a separate measurement of M27189241: 41 s against 35. Not done from Ss7.2: "end not assessable" without monitoring, and "censored" at discharge, as explicit inferences |
| M6 ✓ | **Class 1 rule:** a check on the inference of another rule goes into `SetValue`; `Condition` holds only the guard of one-time occurrence and of presence of the write's data | Sec. 4 | **Done 20 November.** AKI v2.6 (`caseLabel` ×2), sepsis v1.1 (`sepsisLabel`, `inIcu`). Validator rule 11: `Condition` does not compare the value of an inference that `SetValue` does not read; three readiness guards on creatinine are marked `# [ready]`. Check: `final 0, history 0` on `bench/` (`bench/out/v2.6` against `v2.5-engb36a`) and on the MIMIC demo with both models (550,801 events against the R3 run); journal class 1 is 0 for both models, `structure.cjs` without violations. Fingerprint: `eval/fingerprints/mimic-demo-v2.6-sepsis-v1.1-b36a4751.json`. The counterfactuals were not rerun |
| M7 ✓ | **Weight and AKI onset on real data.** In MIMIC weight is entered later than it is measured. In the oracle 3 admissions have a different urine output onset, and one has a case only in the oracle | Document 15, Sec. 4 | **Done 22 November, AKI v2.10.** The decision follows the definition: D9 "weight at the time of the observation" does not depend on availability, so a weight entered later revises urine output hours retroactively. This is the same pattern as M1 and M9: a late write revises an inference, and the moment of knowledge is visible separately (`recognitionDelay`). What got in the way was not the model but the `uoFrozen` freeze: a urine output hour was no longer recomputed `recalcHorizon` (2 h) after its availability. In MIMIC the first weight for 9 admissions was entered 6–58 h after measurement, and 146 urine output hours stayed "no weight" forever; in the oracle there are 0 such hours. After removing the freeze, MIMIC: Z7 (normal against oracle): 0 violations, previously 4 admissions (M21101111: case only in the oracle; M25129047, M27996267: onset; M27738145: stage time). M21101111 has a case, M25129047 has an onset 2 h earlier, and `recognitionDelay` grew from 1.3 to 3.3 h: the case was recognized when the weight arrived. Remaining are 2 "different stage sequence" observations (M21101111, M27996267): in the normal run the stages become known at once, without the intermediate one; and urine output windows differing in the last digit (`uo6h` for 15 hours, `uo12h` for 22, `uo24h` for 23) (summation order, Ye6). Active "`missing = weight`": 0 (was 146); class 2 inferences are fewer by 146. Train: Z7, Z9: 0 discrepancies; against v2.9, 3 urine output hours changed (P0242, P0342: the weight came later), the cases are the same. For the demonstration admissions only the weight of individual urine output hours is affected, and it is not part of the scenes; document 19 stays on the v2.9 run. Meanwhile the engine changed to `639b7cf0` (T-467: an empty collection is absence in `IsDefined` / `Coalesce`); v2.9 on it matched `b36a4751` completely (train, oracle, MIMIC: final 0, history 0). Fingerprints: `eval/fingerprints/v2.10-639b7cf0.json`, `mimic-demo-v2.10-sepsis-v1.2-639b7cf0.json` (normal and oracle) |
| M8 | Sepsis: cultures with a date only (6 %): the model takes midnight, mimic-code takes the day with a preference for the exact time | Document 15, K3 (`cx:date_only`) | A model assumption; mark it in the inference if a presentation needs it |
| M9 ✓ | **An episode end confirmed by the clock is not revised by a late result.** P0058 (train): a creatinine exactly at the threshold (1.24 = 0.94 + 0.3) drawn in the hold window at 04:26 but available at 08:29, after the end was confirmed at 05:52. The reference implementation and the oracle do not close the episode; the normal run closes it. This is the only Z7 violation on train v2.8: the clinical end time depends on the availability delay. Cause: `creatinineEvidence` is bounded by `resolvedAt`, and `resolvedAt` itself is `Immutable` | Document 16, M5 | **Done 22 November, AKI v2.9.** `resolvedAt` without `Immutable`: the hold and window check is in `SetValue`, ⊥ revokes the end. The first probe (21 November) was not accepted: in 5 MIMIC cases (M20364112, M21027282, M27411876, M27660781, M28258130) the end was revoked without a deviation in the window, and episodes overlapped (Z8). **The cause was in the model, not in the engine:** `caseBaselineObservation` ("the first positive creatinine after `lowerLimit`") was not bounded on the right by the episode end. For an episode by urine output only, a creatinine of the next period became the grounds of its baseline. `recoveryFrom` switched the branch, and the end got ⊥ with an empty `Cause`. In v2.6–v2.8 these 5 ends were held only by `Immutable` with `recoveryFrom` deleted (structure: "`resolvedAt ← recoveryFrom`: 5"). A minimal example: `probe/cycle.cjs`, scenario S4. The fix is the pattern "all queries from which a boundary is derived are bounded by that same boundary": `caseBaselineObservation` is taken from `creatinineEvidence`. Train: Z7 and Z9: 0 discrepancies; against v2.8 only P0058 changed, the end is written and revoked by a late write. The oracle matched v2.8 completely. MIMIC against v2.8: only these 5 episodes changed: the baseline grounds are empty, `recoveryFrom` is kept. The values of `resolvedAt`, `onsetAt` and `stage` are as before, no structure violations, the `resolvedAt ← recoveryFrom` anomaly disappeared. Time: as for v2.8 at equal load (M20044587: 11.9 s against 13.4; P0472: 29.3 against 26.3); the full runs went on a loaded machine, their times are not comparable. Fingerprints: `eval/fingerprints/v2.9-b36a4751.json`, `mimic-demo-v2.9-sepsis-v1.2-b36a4751.json` |

**Ph6 (23 November).** `RuleSource` is present on every inference shown by the demonstration (document 19) and the Ph9, Ph10 chains: 47 of 47, of which 31 are a guideline item (KDIGO 2012, Sepsis-3: Singer, Seymour, Vincent; ADQI), 16 a model rule. For a model rule, `guideline` holds `Правило модели` ("model rule"), and `section` holds the number of the decision or assumption and the document where it was adopted (D5, D8, D9, Ss7.2, S1–S6, A2, A3). A guideline item that is not in the guideline was not used: for example, KDIGO does not define the moment of AKI onset, and the source of `onsetAt` is D8. In all, 57 inferences of 135 have a source (was 11); none accepted by the expert. Checked that `RuleSource` does not change inferences: 6 MIMIC admissions (the demonstration and the Ph9, Ph10 examples) against `out/r10/v13` and 20 train admissions against `out/r8/train-v210`: `final 0, history 0`.

### Engine

The questions on Ye1b, Ye4, Ye5 and Ye9 are collected in a letter to the architect: [20-questions-to-engine-architect.md](20-questions-to-engine-architect.md) (23 November). Each has the problem, a minimal example, the workaround in the model, options and the question.

| No. | What | Status |
| --- | --- | --- |
| Ye1b | Grounds of an inference with an empty query result: reads outside the candidates (window, parameters, clock) go into `Cause` | **Closed 24–26 November in the model** (document 21, item 3.1: search statuses, AKI v2.12, sepsis v1.4; remainder: 27 events on SOFA components). Earlier text: a question to the architect, narrowed (Sec. 4). The earlier Ye1 (`Condition` in `Cause`) is not needed: class 1 is solved in the model. **Clarified 23 November** (document 20, `probe/architect.cjs`): if the query is in the same expression, window bounds and parameters are already in `Cause` even with an empty result. `Cause` is empty when absence passes through an uncomputed intermediate property (`ventilated ← ventilationAtGas`, `missing ← baseline`, `episodeStatus ← resolvedAt`) |
| Ye3 | Deciding cause in `Cause` | Package D; not needed: explicit grounds relations work in two models |
| Ye4 | Actor of the case header (T-381) | **Closed 24 November:** D-201 in the engine, actor `registry` in the models (document 21, item 3.4). Earlier text: does not get in the way of the demonstration: birth is traced through the `Cause` of the header to the `openSepsis` / `openCase` batch (document 19). The header actor is `feed`; the question to the architect remains |
| Ye5 | Warning about a silent strict miss | Confirmed by the material: in R3 the comparison `flag == "unable"` with `flag` absent gave U, and the GCS sum was never computed. Only the structural check found it. Needed for models written by an LLM |
| Ye6 | Decimal arithmetic | A tolerance is enough |
| Ye8 | Two revisions of one model in the graph | Not checked |
| Ye9 | **An inference that bounds its own grounds, and `Immutable` as a latch.** The episode end bounds the query of the grounds it is itself derived from. The probe `probe/cycle.cjs` showed: the loop itself does not toggle the state, and without `Immutable` a legitimate revocation works (S2: the `Delete` has 8 grounds). What breaks it is a query not bounded by this boundary (S4): a foreign write gets into the grounds, the inference is revoked with an empty `Cause` (class 2), and the write ends up in the grounds of two episodes. `Immutable` does not fix such an error but hides it: the value holds with its grounds deleted. The model pattern: all queries from which a boundary is derived are bounded by it (AKI v2.9, M9) | Questions to the architect: (1) a validator rule: a query in the inference chain of a property that bounds other queries of the same chain but is not itself bounded by it gives a warning; (2) show a current inference with deleted grounds (`Immutable`) in the traceability journal as a separate class; (3) whether revocation by a separate condition (`Revoke: <condition>`) is needed, so that the grounds of a revocation are explicit rather than an empty `Cause` |

### Tools and analysis

| No. | What | Status |
| --- | --- | --- |
| Aa1 ✓ | Chain export "inference → writes → rule" with the reading rules of Sec. 4 | **Done 20 November:** `eval/chain.cjs`, document 19, Sec. 2 |
| Aa2 | `Cause` visualization, the stand | Not done in R6: the stand has not been updated. The machine-readable chain export is ready (`chain.cjs --json`) |
| Aa3 | Protocol for building a model with an LLM + expert | Out of stage scope; material: EFFORT.md and the R3 defects |
| Aa4 | Clinical metrics | Out of stage scope |

**Closed in stage 2:**
- Ph7 of document 17: the reproduction package (23 November; Sec. 6c, `repro/`);
- Ph6 of document 17 (M4): `RuleSource` on all shown inferences (23 November; Sec. 5, after the models table);
- Ph10 of document 17: the competing explanation of the renal increase, with the choice by order in time, sepsis v1.3 (22 November; Sec. 6b, fingerprint `eval/fingerprints/mimic-demo-v2.10-sepsis-v1.3-saaki-v1-665742ef.json`);
- Ph9 of document 17: the SA-AKI model over AKI and sepsis inferences (22 November; Sec. 6a, `model/sa-aki.bsl`, fingerprint `eval/fingerprints/mimic-demo-v2.10-sepsis-v1.2-saaki-v1-665742ef.json`);
- Ph2 of document 17: a bitemporal store in Python (22 November; `reference/sepsis/bitemporal.py`, `EFFORT.md`, stage 3). One pass takes 7.9 s against 55 s for full recomputation; at 22,621 moments it matched the full recomputation, and the course of inference for 80 stays matched `prospective`;
- M7 and M2: AKI v2.10, without the urine output freeze (22 November; fingerprints `eval/fingerprints/v2.10-639b7cf0.json`, `mimic-demo-v2.10-sepsis-v1.2-639b7cf0.json`);
- M9: AKI v2.9, revocable episode end (22 November; fingerprints `eval/fingerprints/v2.9-b36a4751.json`, `mimic-demo-v2.9-sepsis-v1.2-b36a4751.json`);
- M5: AKI v2.8, Ss7.2 (21 November; fingerprints `eval/fingerprints/v2.8-b36a4751.json`, `mimic-demo-v2.8-sepsis-v1.2-b36a4751.json`);
- M1 and M3: AKI v2.7, sepsis v1.2 (21 November; fingerprints `eval/fingerprints/v2.7-b36a4751.json`, `mimic-demo-v2.7-sepsis-v1.2-b36a4751.json`);
- Ye2: replaced by a reading rule (Sec. 4);
- Ye7: `Let` is done and in use;
- Aa5: this is K8, done;
- Ss5: control numbers;
- Ss1–Ss4 were not needed as of this document: a run of two models takes 1309 s under the "one hour" condition. Later (23–26 November) speed became a task: see document 21, Sec. 9 (T-490–T-492, full package ≈ 21 min).

## 6. What goes into the demonstration (R6)

Only what is confirmed:
- **one write, two models:** a creatinine in the grounds of an AKI case and of renal SOFA (K2); a nephrotoxic antibiotic order in the AKI and sepsis models at once (K5, 25 cases);
- **confirmation by the future:** suspicion time assigned retroactively, recognition when the second element of the pair arrives (K3, K5);
- **the as-of-*t* view:** an answer to "what was known in the morning" from one run (K4);
- **"unknown" ≠ "no":** where mimic-code would say "no sepsis" (K6, 56 suspicions);
- **two hypotheses:** an AKI that started before the window, next to sepsis (K7);
- **comparison with SQL** on the same admissions: discrepancy classes as differences of definitions (K8).

**Candidates:**
- M22987108: K7 with a renal increase, sepsis holds without the kidneys;
- M27487226: the same (not from sepsis v1.3 on: the AKI ended before the SOFA window, the renal increase explains sepsis, Sec. 6b);
- K4 views with a revision of the deciding inference after *t*: M22081550, M22589518, M23488445.

The reading rules Aa1 and M6 are done. The demonstration: [19-demonstration.md](19-demonstration.md). The demonstration turned up one more example of an M3 tie: M22081550 has two antibiotics with the same start time, 04:00. From v1.2 on, the choice between them is set by the model (by label).

## 6a. Ph9: SA-AKI, a model over the inferences of two models (22 November)

Ph9 of document 17: a third model reads only the inferences of the first two, not the writes, and shows the propagation of revision.

**Model:** `model/sa-aki.bsl` and `model/sa-aki-init.bsl`, 55 lines without comments, 8 of them rules. Written from the ADQI 2023 definition (Zarbock et al., Nat Rev Nephrol 2023;19:401–417): SA-AKI means Sepsis-3 and KDIGO criteria at the same time, AKI within 7 days of the sepsis diagnosis; early is within the first 48 h, late is from 48 h to 7 days.
- Reads: `sepsisOnsetAt` of the sepsis case; `onsetAt`, `resolvedAt`, `stage` of the AKI cases; the clock and parameters.
- Infers on the sepsis case: `saAkiCase` (a relation to the AKI case, the grounds), `saAkiOnsetAt` with the moment of recognition, `saAkiTiming` (early / late), `saAkiStage`, `saAkiStatus` (yes / no / window open), `akiBeforeSepsis`.
- Model assumptions, not clinical rules:
  - [A1] the sepsis diagnosis is `sepsisOnsetAt`;
  - [A2] SA-AKI is AKI with an onset not earlier than sepsis; an AKI that started earlier and continues is shown separately (`akiBeforeSepsis`; this is the Ph10 question);
  - [A3] "no" only when the clock has passed the 7-day window; before that, "window open".
- `RuleSource` on two inferences (`saAkiCase`, `saAkiTiming`), not accepted by the expert.

**MIMIC demo** (257 admissions, AKI v2.10 + sepsis v1.2 + SA-AKI v1, `out/r9/saaki`; 623 s on 6 processes, the same as without SA-AKI, 637 s):
- non-interference: without the SA-AKI properties the run matched AKI v2.10 + sepsis v1.2 (`final 0, history 0`);
- validator: 0 errors; structural check of both profiles: no violations, no new events with an empty `Cause`;
- of 87 sepsis cases, SA-AKI in 52 (early 43, late 9), no in 30, window open at the end of observation in 5 (the clock runs until discharge + 48 h). Stage 3: 18, 2: 18, 1: 16. An AKI that started before sepsis and continues: in 7;
- `eval/sa-aki.cjs`: SA-AKI recomputed from the final values of the inferences matched the model inference in 87 of 87; of 411 SA-AKI events, none has a write as its direct grounds.

**Revisions on the demo:** 109 in 73 cases. What shifted them, by new grounds against the earlier ones:

| Revision | Count | What shifted it |
| --- | --- | --- |
| SA-AKI stage rises | 42 | `stage` of the AKI case |
| "Window open" → "yes" | 36 | birth of an AKI case in the window |
| "Window open" → "no" | 30 | the clock passed the window |
| SA-AKI onset | 1 | `onsetAt` of the AKI case: M27996267, a late weight revised the AKI onset (M7) |

Sepsis onset is never revised on the demo (Sec. 1), so the propagation of revision from sepsis was checked with counterfactuals.

**Counterfactual `delay_onset_pair`**: a new kind of edit in `eval/sepsis-variants.cjs`. The cultures of the onset suspicion pairs become available 48 h after the next satisfied suspicion. The sepsis case is born with a late onset, and when the culture arrives the onset is revised backwards. Variants for 36 of 87 admissions where there is a next suspicion and its pair is a different culture (`out/r9/cf-pair-run`):
- sepsis onset revised in 32;
- 9 SA-AKI revisions whose new grounds include the new sepsis onset: status 7 (the window closes by the clock earlier), early → late 2 (M28157142~cf5, M29276678~cf5);
- in 3 variants "AKI before sepsis" was removed (M22429197~cf5, M27738145~cf5, M28477280~cf5);
- reconciliation by final values: 36 of 36, no structure violations.

Example: M22429197~cf5. On 04.01 at 13:06 sepsis is recognized with onset 04.01 07:00; the AKI with onset 30.12 16:00 is then before sepsis (`akiBeforeSepsis`), and SA-AKI is "window open". On 06.01 at 07:00 the delayed culture arrives: sepsis onset is revised to 30.12 00:00, and in the same commit SA-AKI becomes "yes", early, stage 3, and `akiBeforeSepsis` is removed. The earlier answer stays in the history; the new one refers in `Cause` to the new sepsis onset.

A retrospective query over the final tables gives only the final answer (which is what `eval/sa-aki.cjs` recomputes). What the answer was before the revision, and when and because of which inference it changed, is visible only from the history of inferences.

The `delay_lab` variants (47, the worst SOFA lab result 24 h later) do not shift sepsis onset: a late lab result delays only recognition.

**Found along the way.** The K3 check of the sepsis profile compared recognition with the availability of the current culture of the pair. When the pair culture changes later with the same suspicion time, this gave a false violation (M27525946~cf5: a blood culture drawn at the moment of the antibiotic but available later, while the pair was first given by a urine culture). Fixed: the earliest available culture from the `pairCulture` history is taken. On the main run the check output did not change.

**What is missing:**
- "no" → "yes" by a late AKI did not occur either on the demo or in the variants;
- a clinical check of the definition and of assumptions A1–A3.

Fingerprint: `eval/fingerprints/mimic-demo-v2.10-sepsis-v1.2-saaki-v1-665742ef.json` (sets `mimic-demo` and `cf-delay-onset-pair`). Engine `665742ef`: against `639b7cf0` only documents changed, the build is the same.

## 6b. Ph10: competing explanation of the renal increase (22 November)

Ph10 of document 17: did renal SOFA rise because of sepsis, or because of an AKI that started earlier? The AKI model knows the start and end of the episode; the choice rests on the order of events in time. Done when the grounds of the choice are visible in `Cause`, and both explanations are kept in the graph.

**Sepsis v1.3** (`model/sepsis.bsl`, on the sepsis case):
- `renalBySepsis`: the first hypothesis: the renal increase is part of the organ dysfunction of sepsis. A relation to the onset suspicion with a renal increase;
- `renalAlternative`: the second hypothesis: an AKI that started before the SOFA window **and had not ended by its start**. Before v1.3 this was any AKI that started before the window;
- `renalAlternativeEnded`: an AKI that started before the window and ended by its start: a rejected explanation;
- `renalAttribution`: the choice: AKI ongoing at the start of the window gives "aki", otherwise "sepsis" [S6]. `Cause` holds both hypotheses and the rejected AKI, if there was one. Source: Singer 2016: the baseline score is zero only if dysfunction before the infection is unknown; the rule of order in time is a model assumption;
- `sofaDeltaAttributed`, `sepsisUnderAttribution`: the increase and the Sepsis-3 criterion under the chosen explanation: with "aki" the renal increase is not counted.

The earlier `sofaDeltaWithoutRenal` and `sepsisWithoutRenal` remain.

**MIMIC demo** (`out/r10/v13`, AKI v2.10 + sepsis v1.3 + SA-AKI v1):
- against sepsis v1.2 (`out/r9/saaki`, without the new properties) 4 values differ in 3 cases, all from the refinement of the second hypothesis: for M27487226, M28861356, M28872262 the AKI ended before the window, and `renalAlternative` was removed; for M27487226 `sepsisWithoutRenal` was removed too. Everything else, including SA-AKI, matched (`final 0, history 0`);
- a renal increase is present in 45 of 87 cases. Choice: "sepsis" 44, of which M27487226 has an ended AKI in the grounds of the choice; "aki" 1 (M22987108, both hypotheses current, sepsis holds without the kidneys too: increase 14 with a threshold of 2);
- there are no cases on the demo where sepsis rests only on a renal increase explained by AKI (`sepsisUnderAttribution` = no), as in K7;
- `eval/sepsis-unknown.cjs` (Ph10 checks): the choice matched the order in time recomputed from the final `onsetAt` and `resolvedAt` of the AKI cases in 45 of 45; the infection hypothesis is in the `Cause` of the choice in all, the AKI hypothesis with "aki", the ended AKI with "sepsis". No violations;
- validator: 0 errors; structural check of both profiles: no violations. New in the class 3 journal: `sepsisUnderAttribution ← sofaDeltaAttributed`: 37 (same value, the increase changed), as for `sepsisWithoutRenal`;
- the time on a loaded machine is not comparable (full run 1773 s at a load average of 14). Re-measurement of three admissions one at a time: the difference between v1.2 and v1.3 is smaller than the spread of one version (M20044587: 3.9–6.6 s).

Chains: `out/r10/demo/5-chain-attribution.txt` (M22987108, "aki") and `5-chain-attribution-ended.txt` (M27487226, "sepsis" with an ended AKI). The choice was not revised in any demo case.

Fingerprint: `eval/fingerprints/mimic-demo-v2.10-sepsis-v1.3-saaki-v1-665742ef.json`.

## 6c. Ph7: reproduction package (23 November)

Ph7 of document 17: one command on a clean copy with the MIMIC-IV demo reproduces the numbers of the claims. Done when each number is checked against the expected value, and the inferences against the fingerprint.

`sh repro/run.sh` (description: `repro/README.md`) starts from the raw data:

- the generator with seed 1 and MIMIC adapter v3;
- the validator;
- runs, sepsis counterfactuals, K4 views;
- reference implementations;
- all `eval/` checks.

Output: `out/repro/summary.md`: about 50 numbers Z1–Z10, K1–K9, Ph2, Ph6, Ph9, Ph10 against `repro/expected.json`, and the fingerprint of all eight sets against `repro/fingerprint.json`.

Run of 23 November (AKI v2.10, sepsis v1.3, SA-AKI v1, engine `665742ef`):

- all five streams matched byte for byte those the stage 1–2 runs used: train, test, counterfactuals, MIMIC v3, the source histories of the counterfactuals;
- the reference implementations matched the earlier ones: the sepsis baseline inferences byte for byte, the bitemporal table with 0 differences at 22,621 moments;
- all steps finished with code 0;
- the numbers matched documents 12, 15 and 16, except Z6;
- Z6 on v2.10: of 821 differences, 792 are traced to the changed write, while document 12 has 788. These are numbers of different model versions, not a reproduction error: 788 is what the same check gives on the v2.5 exports (`e1-cfvar`, engine `7ebc63a9`). There are 821 differences in total in both versions, and 29 inferences from absence in both;
- the whole package took about 2 h on a loaded machine (load average up to 48). The longest were the MIMIC run (26 min) and `delay_onset_pair` (16 min). With `--quick` (without the MIMIC oracle and the K4 views) it is 28 min shorter.

Not in the package:

- time: it is in the summary but not checked;
- the clinical check (Ph8);
- ~~the status of `docs/BSL-Spec-LLM.md` in git~~: the specifications are kept in the engine repository: `boldsea.loc/docs/specs/BSL-Spec-LLM.md` (document 22, B5).

## 7. Documents

| Document | Status |
| --- | --- |
| 13 Stage 1 results and debts | The stage 1 results stand; the list of debts is replaced by Sec. 5 of this document |
| 14 Stage 2 plan | R0–R6 done |
| 15 Stage 2 claims | Final: claims, criteria, results |
| 16 Stage 2 results | This document |
| 17 Expert review of stages 1–2 | Review of documents 12–16 by a clinical expert (AI) and the finalization plan |
| 18 Project analysis and recommendations | Analysis of the PoC state and the order of finalization |
| 19 Demonstration | Scenario and materials of R6 |
| 20 Questions to the engine architect | Letter on Ye1b, Ye4, Ye5, Ye9 |
| 21 Engine decisions | The architect's decisions and their implementation in the models (AKI v2.13, sepsis v1.4) |
| 22 Readiness audit and progress report | State as of 26 November, register of open questions |
