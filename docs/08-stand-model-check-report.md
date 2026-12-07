# Report: fixes to the AKI Course model (v2 → v2.1)

*Translated from the Russian original, which is not published in this repository.*

5 November 2026 · for `boldsea.disease/model/aki-course.bsl`, `model/aki-init.bsl` and the document `docs/02-Реализация-на-BSL.md`

## What was done

The original files were copied to `applications/boldsea.disease/` (`aki-course.orig.bsl`, `aki-init.orig.bsl`), the fixes were made in `aki-course.bsl` and `aki-init.bsl`, the full diff is `changes.diff`. Each change is marked in the code with a `[F…]` or `[O…]` label.

The check on the stand ran in two runs on the same data:

1. the original model — reproducing the errors;
2. the fixed model — confirming the fixes.

Data were written via `commit` in authoring mode as the actors `feed` and `clock` (actor switching via CommandBar); the clock was advanced by explicit writes of `Sim Clock.now`. Scenarios: `test-data-1.bsl` (P1–P3), P4 (late body weight), P5 (repeated abnormality in the hold window). The project validator (`node model/validate.cjs --model … --init …`) on the final copy: 0 errors, 55 warnings under rule 3 (no `RuleSource`, expected until step 2).

## Fixes

| No. | What it was | Fix | Original model | Fixed model |
| --- | --- | --- | --- | --- |
| F1 | `rrtEvidence` is not bounded by the end of the case; the bound `>= lowerLimit` versus `>` in `onsetIntervention` | `startedAt > $.lowerLimit, IsUndefined($$.resolvedAt) == true \|\| startedAt <= $$.resolvedAt` | P1: RRT after N1 was resolved retroactively raised N1 to stage 3 (`basis = observed`) and at the same time gave birth to N2 | N1 stays at stage 1, RRT — only in N2 |
| F2 | In `lastAbnormalAt` a strict `$.caseBaseline` inside `Filter`: for a case without a positive creatinine — a strict miss | Soft `$$.caseBaseline` under `IsDefined` | P2 (oliguria, creatinine normal): no `lastAbnormalAt` and `recoveryFrom`, the case is never resolved | `lastAbnormalAt` 04-01 07:00, `recoveryFrom` 08:00, `resolvedAt` 08:00 |
| F4 | `stageObservedAt` does not take RRT into account | Added `startedAt` from `rrtEvidence` when `stage == 3`; nested `Union` (takes 2 arguments) | P3 (RRT only): `stageObservedAt` and `recognitionDelay` are missing, G4 loses such cases | `stageObservedAt` = RRT start |
| F5 | `recMeasureWeight` makes an inference from absence without a horizon (violates Ss4 and validator rule 4) | True only if there is a frozen (`uoFrozen`) urine output hour without weight and not a single weighing with a value | P1 and P3 (no urine output at all): `recMeasureWeight = 1` | `0`; appears only when urine output could not be computed within the horizon |
| F6 | `ValueCondition: availableAt >= observedAt` only on creatinine | Added on Weight and UrineOutput | — | A urine output write with `availableAt < observedAt` → `E_VALUE_CONDITION` |
| F7 | `Conclusion.value` (Numeric) cannot hold the `caseStart`/`caseEnd` moment; no link to the case | New properties `akiCase` (→ `AKICase`) and `eventAt` (DateTime) | — | The `kdigoref` conclusion about the case start is written with a reference to `AKI P1 N1` |
| F8 | If there is no `Permission`, any actor can write: the `AKICase` header, the whole `RuleSource`, the `Conclusion` properties | `AKICase`: `Permission: dataFeed` (the batch initiator is `feed`); `RuleSource`: `clinicalExpert` on the header and properties; `Conclusion` properties: `Permission: $.$Actor` | — | `clock` creates a case → `E_PERMISSION`; `feed` creates a `Conclusion` → `E_PERMISSION`; `expert` edits the `kdigoref` conclusion → `E_PERMISSION`; birth of a case by a batch from `feed` works |
| F9 | `caseBaseline` is taken from an observation without a grounds relation (validator rule 7) | Relation `caseBaselineObservation` (Immutable), `caseBaseline := @.caseBaselineObservation.baseline` | Rule 7 warning | `caseBaselineObservation = p1-scr-2`, no warning |
| F10 | "Positive" (`stageScr ≥ 1`, including by rise) and "normal for resolution" (≤ `resolutionFactor` × baseline) are defined differently | In `lastAbnormalAt` an abnormality is also a creatinine with `stageScr ≥ 1` | P5: the positive `p5-scr-5` in the hold window did not prevent resolving N1; N2 was born at the clock tick | `p5-scr-5` stays evidence of N1, N1 is not resolved too early, no N2 |
| F11 | Comparison with thresholds in binary arithmetic: 1.2 − 0.9 = 0.29999…, and `absRiseMet = 0` for a rise of 0.3. The reference implementation (`reference/kdigo.py`) compares with a tolerance `EPS = 1e-9`, the model without a tolerance: a direct divergence from the reference implementation | Parameter `tolerance` in `AKI Settings` (1e-9, like the reference implementation's `EPS`), subtracted in `absRiseMet` and in all `ratio` comparisons in `stageScr` | P5: `p5-scr-4` (1.2 after 0.9) — `absRiseMet 0`, `stageScr 0` | `absRiseMet 1`, `stageScr 1` |

F10 is a semantic decision. It was made according to the wording of Ss7 ("a series of normal values"), but the expert must confirm it, and it must be carried over to the reference implementation in the same way.

## Optimisations

| No. | What | Change | Check |
| --- | --- | --- | --- |
| O1 | The birth gates were copied 6 times (`caseLabel` + `openCase` × 3 models); `openCase` implicitly depended on line order; `patientLabel` was written on every positive observation, including before admission and with an open case | `caseLabel` builds the label from `@.patient.$Value`; `patientLabel` — only when `caseLabel` is set; `openCase`: `IsDefined($$.caseLabel) && IsDefined($$.patientLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0` | Birth of N1/N2 from creatinine, urine output and RRT — as in the original model |
| O2 | `nephrotoxicActive` and `recRepeatScr` read the clock on every tick for all cases, including resolved ones | `Condition: IsUndefined($$.resolvedAt)` | Values before resolution are the same; the effect on time was not measured (see below) |
| O4 | `patientLabel` is a helper property only for substituting the patient into the birth batch (one for each of the three sources) | Per document 06, Pp5.2: in the batch template `: patient: @.patient.$Value`; the `patientLabel` property and its declaration are removed, `openCase` no longer waits for it. The comment is moved above `openCase`: it must not be placed inside the batch body | Cases from creatinine (P1), urine output (P2), RRT (P3) and the repeated N2 (P1) were created with the correct `patient`; there are no `patientLabel` events; no batch controller errors |

## Decisions from documents 05 and 06 without engine changes

Document 06 assesses proposals Pp1–Pp9 from 05. Almost all of them are engine changes. Three things can be done without the engine; the check of each:

| Decision (06) | Check | Result |
| --- | --- | --- |
| Pp5.2: the batch template substitutes the path `@.patient.$Value`, so `patientLabel` can be removed already now | On the stand — see O4 | **Correct, applied (O4).** `caseLabel` stays: the episode number (`Count(...) + 1`) cannot be expressed as a path in the template; that needs `{{ }}` expressions (package E) |
| Pp8: `#` in a string is escaped as `\#` | `dryRun` on the stand. `#` in a string literal of a single-line expression (`:: SetValue: Concat("AKI ", $.x, " #", "1")`) — rejected with `E_EXPRESSION_UNBALANCED_QUOTES`: the rest of the line is read as a comment. With `" \#"` the batch passes. `#` at the start of a line of the body of a multi-line template (`DataType: BSL`, like `# $.command` in the agents system application) passes without escaping and is carried into the generated BSL code | **Not applied**: the model has no `#` in literals (the case number is written via `" N"`). If `" #"` is brought back into `caseLabel`, write `" \#"`. Refine in document 06: the problem concerns only a literal in an expression; the template body is not affected |
| Pp7 (workaround until the engine fix): check the relation separately, not `IsDefined(@.ref.x)` | Review of all `IsDefined`/`IsUndefined` in the model: the only path through a relation is `IsDefined(@@.patient.baselinePreAdmission)` in `method`; `patient` on an observation is always set (written first by contract), there is no miss. `onsetAt` already uses the workaround. The new v2.1 expressions need no workaround: `caseBaseline` is taken with a strict `@.caseBaselineObservation.baseline` — with an empty relation the value is simply not written, as it should be | **The model is correct**, no changes needed |

The rest needs the engine and is not applied to the model: topological recomputation and the batch result (Pp1), pruning of window subscribers (Pp2), `MinBy`/`MaxBy` and the deciding cause (Pp3), condition reads outside `cause` (Pp4), the author and `cause` of the batch, the creation key (Pp5.1, Pp5.3), `Let` and named expressions (Pp6), `IsDefined` as a total function (Pp7), `Median`/`Pow` (Pp9).

Addendum to the "Infrastructure" section of document 05: writing on behalf of a given actor (T-149) and resetting the graph on the stand already work — the actor is switched by the CommandBar command, the reset is `ResetAgent`. All checks in this report were done that way.

## Model architecture: dataflow or state machine

The model was checked against the rules of `bsl-process-design-rules.md` (R1, R7, R12, R14). Conclusion: **it is dataflow; there is no state machine.**

- No condition reads a status. Conditions rely on facts: presence of a value (`IsDefined($$.value)`, `IsUndefined($$.resolvedAt)`), a clinical quantity (`stageScr >= 1`, `stageUo >= 1`) and clock time.
- The only status, `episodeStatus`, is a projection under R7: two branches from the fact `resolvedAt`, and nobody reads it.
- "The case is open" is the absence of the fact `resolvedAt`, not the value of a state variable.
- `stage` is a measured quantity. Only recommendations and nested properties read it; conditions do not depend on it.

Two proposals for optimising the architecture (**not applied** to the model, not checked on the stand):

| No. | What is visible | Proposal | Cost and risk |
| --- | --- | --- | --- |
| A1 | Conditions set the order of computation, not the possibility of an event. The same input readiness condition `IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 \|\| IsDefined($$.absRiseMet)) && ($$.n7d == 0 \|\| IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)` is repeated on `assessment`, `missing` and `stageScr`. This is a workaround for computing from the state before the wave (document 05, Pp1); in the table of signs — "one condition on many nodes" | Under R14 — move the condition into one inferred fact on the observation (for example, `inputsReady`, Boolean, `SetValue` from the same expression), and reduce the three conditions to `$$.inputsReady == true`. The fact is visible in the card and can be found by a query | An extra event per creatinine observation. The fact itself is computed in the same wave. It must be checked that it does not give an intermediate `false → true` and that the stage is not computed before the inputs (probe `probe/late.cjs`, `listEvents`). After Pp1 in the engine both the fact and the conditions go away |
| A2 | Case birth is repeated in three models: Creatinine, UrineOutput, RRT. The pair `caseLabel` + `openCase` is copied with identical queries "no open case" and "observation later than the end of the previous ones". Under R12 a fourth source (for example, a new marker) will need a fourth copy | One inferred fact on `Patient` — the first positive evidence (creatinine, urine output or RRT start) after admission and after the end of the last case — and one `openCase` node in the same place. The sources then only supply facts (`stageScr`, `stageUo`, `startedAt`), and one node answers "when a case is born" | The patient's `SetValue` gathers three collections and is recomputed on every observation of the patient — a speed question until Pp2 in the engine. A check on a long series (MIMIC demo) and a repeat of scenarios P1–P4 (N1/N2, all three sources) are needed |

Separately — `uoFrozen`: the recomputation freeze flag is read by six urine output nodes and `recMeasureWeight`. Formally it is a fact (the recomputation horizon has passed); in meaning it is a computation optimisation. Left as is: it goes away with Pp2 (pruning levels) in the engine.

## What was not checked on the stand

- **F3 — intermediate `stageUo` values.** On the first computation of a urine output hour there are no intermediate values: each hour has one `stageUo` event, and `missing` also has one. Recomputation with late body weight (P4) gave the correct final value. But `$(EVENTS, …)` on the stand returns only the current values, without history, so intermediate events during recomputation are not visible. The check must be done with the `probe/late.cjs` probe on the in-memory engine (`listEvents`): a retroactive weight write and a count of `stageUo` events for the affected hours. If intermediate values are confirmed — a readiness condition following the pattern of D3.
- **O3 — freezing the evidence queries after resolution** (the `filterTruth` bottleneck at the case level) and the effect of O2 on time. Both measures are hypotheses to be measured on MIMIC demo in the replayer; on the stand timing is not indicative.
- **Repeated expressions** (pairs of `Count` + `Sum` over a window for urine output) are left untouched: separate facts would give extra events. This is a task for named expressions in BSL. The readiness condition on creatinine is proposal A1.

## What to carry over to the original

1. `model/aki-course.bsl` — apply `changes.diff` (or replace the file with `aki-course.bsl` from here, fixing two header lines).
2. `model/aki-init.bsl` — add `: tolerance: 0.000000001`.
3. `probe/app-v2.bsl` / `probe/init-v2.bsl` — the same change, otherwise the probes will run on the old model.
4. `docs/02-Реализация-на-BSL.md`:
   - §5 — replace the model code and the initial values;
   - §2 Ss7 — add: the abnormality for resolution includes a positive creatinine (F10); the end of a case with RRT is bounded by `resolvedAt` (F1);
   - §4, line 93 — typo "`basis`, `basis`";
   - §1 and §6, D1 — outdated: on the stand the actor is switched by the CommandBar command (`targetActor: feed` / `clock`), writing as `feed` and `clock` via `commit` works. The graph is still single; the reset is `ResetAgent`;
   - §8 — rule 5: the `tolerance` is a parameter, not a literal;
   - §9 — add rows F1–F11 to the findings table;
   - §4 "Layer 2" — the birth batch substitutes the patient by the path `@.patient.$Value`, without `patientLabel` (O4).
5. `docs/05-Предложения-к-движку.md` — in Pp5, note that `patientLabel` has already been removed without the engine (`caseLabel` remains); in "Infrastructure" — that writing as an actor and the reset on the stand work.
6. `docs/06-Оценка-предложений-к-движку.md` — for Pp8: `#` in an expression literal breaks loading (`E_EXPRESSION_UNBALANCED_QUOTES`), `\#` fixes it; `#` in the body of a `DataType: BSL` template works without escaping.
7. `reference/` (the reference implementation) — align F10 (what counts as an abnormality at resolution); F11 already matches `EPS`.
8. `model/validate.cjs` — a minor point: numbers in end-of-line comments (`… # 1.2 - 0.9`) are taken by rule 5 as literals; comments should be cut off before the check.

## State of the stand

The graph holds the final model (with O4) with the test patients P1–P3; the current actor is `feed`. The previous graph (WorkPermitApp) was saved before the reset in `applications/sofocleous-boldsea/before-disease-2026-11-05.live.bsl`.
