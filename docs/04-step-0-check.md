# Check of the AKI model sketch (step 0)

*Translated from the Russian original, which is not published in this repository.*

*Answers to the questions of Section 9 of document 02, and additional findings*

5 November 2026 · to [02-implementation-in-bsl.md](02-implementation-in-bsl.md)

---

## How it was checked

The stand was not needed. The sketch from §5 and the initial values were run in the same engine that runs on the node (`eventflow-core`, build of 2 November), launched in memory. The genesis and the system seed were loaded, the application was fed in replay mode, the data in authoring mode as the actors `feed` and `clock`, and the clock ticked every hour. The scripts are in `probe/`. `app.bsl` is the sketch with three fixes that were needed to load it.

- `run.cjs` — one patient: creatinine rise, stages 1 and 2, recovery.
- `late.cjs` — a result taken earlier but available later.
- `perf.cjs` — hourly urine output and creatinine every 12 h.
- `c.cjs` — the contents of `Cause` and of nested properties.
- `q.cjs` — evaluation of individual expressions.

Launch: `node probe/run.cjs` (needs a built copy of `boldsea.loc`).

What the run does not cover: the browser Apply, publishing over the network, the MCP channel (on that, see D1).

## What had to be fixed for the sketch to load

1. `" #"` in `caseLabel`: `#` inside a string is read as the start of a comment, and the expression breaks. Replaced with `" N"`.
2. `acceptedBy: Range: Person` — there is no `Person` concept. Replaced with `Actor`.
3. `uo12h` and `uo24h` are omitted in the sketch ("likewise…"), but `stageUo` refers to them. Added.

After this the application loads in full (471 events + 24 initial ones).

## Answers to the ⚠ of Section 9

| ⚠ | Result | Conclusion |
|---|---|---|
| 1. Do events read via `$(…)`, `Map`, `Filter`, `MinOf` get into `Cause` | **Yes, but everything read gets into `Cause`, not what was decisive.** `priorMin48h` on scr-4 has eleven causes: `observedAt` and `patient` of all candidates (including scr-1, dropped by the window filter), `value` of the selected ones and the parameter `window48h`. Which observation gave the minimum is not visible from `Cause`. Good news: in ternary expressions only the evaluated branch gets in, and the `AKI Settings` parameters do get in, so the threshold version is traceable | Make the fallback from 02 the **main** approach: explicit relations `priorMinObservation`, `baselineObservation` (`First(OrderBy(window, $It.value))`), and take the number from the selected observation. Then the chain from §7 reads literally |
| 2. Substitution into a block `SetValue` `DataType: BSL`, `@.patient.$Value` | Works: case `AKI P1 N1` is born with `patient: P1` | — |
| 3. The case actor and a repeated batch | A repeated batch with the same label gives one individual, no duplicates. But **the case actor is the initiating session (D-159)**: the first case was created by `feed`, the second by `clock` (a clock tick). Derived properties are written by `engine`. Ss1 ("actor = model") does not hold for case birth | A listener agent with an explicit `actor` (e.g. `akimodel`) and a `Permission` on the `Model AKICase` header. Right now the header has no Permission, and `feed` can create a case by hand |
| 4. Filters with the `$.` anchor, `DateDiff` on a candidate, `DateTime` as text | Works: the 48 h and 7-day windows are correct, `DateDiff` is in seconds | Text comparison is correct only with a single format. The adapter must normalise to `YYYY-MM-DDTHH:MM:SS.sssZ` |
| 5. Nested `SetValue` + `Immutable` on each new value of `stage` | Works: each stage event has its own `basis`, `stageObservedAt`, `recognizedAt`, `recognitionDelay` (stage 1: delay 2 h, stage 2: 3 h). The previous stage and its nested properties remain in the history as replaced | See D4 and D5: the false transition "to 0" and the non-updatable `stageObservedAt` |
| 6. Recomputation on a late result | Works: `onsetObservation` is revised to an earlier observation, the derived values of later observations are recomputed, the previous values are kept | **Intermediate values within a single batch** also get into the history (D3), so without a fix "revision by event sequence" will count false revisions |
| 7. Performance | 96 h of hourly urine output + creatinine every 12 h: ~1900 events, **113 s**. Time per day grows: 1.6 → 12 → 35 → 65 s. The reason is that each new observation recomputes the window queries of all previous observations | For an admission of 1–2 weeks with hourly urine output this is tens of minutes per patient. Aggregate urine output in the adapter to 6-hour sums and narrow the recomputation (Condition on the window) — before the MIMIC run. Batch checking in the in-memory engine instead of the stand (D1) |
| 8. `Avg`/`MinOf` on an empty collection | `MinOf` on an empty collection gives `⊥`, the event is not written | — |

## Additional findings

**D1. The MCP channel cannot write on behalf of `feed` and `clock`.** `commit` has no actor parameter, and everything is written as the node's actor (the identity of external clients is the open T-149). This means `commit_as(feed, …)` and `commit_as(clock, …)` from §6 are not available on the stand, and `Permission: dataFeed/timekeeper` will reject a write from the node. Options:

- (a) a batch run in the in-memory engine: the same engine, the actor is switched, the graph per patient is created instantly — this is how the probes work;
- (b) drop the feed roles for the duration of the PoC.

I propose (a) for the G1–G7 runs, and using the stand for demonstrating chains in the UI. Separately: "a fresh graph per patient" on the stand is a node reset operation, and it is not available from MCP.

*Update of 5 November (report 08):* there is a workaround on the stand. The actor is switched with a CommandBar command (`targetActor: feed` / `clock`), after which `commit` writes as that actor; the graph is reset with `ResetAgent`. Model v2.1 was checked this way. For the G1–G7 runs option (a) remains more convenient, but the stand is no longer limited to the node's actor.

**D2. "Unknown" turns into "no" when a boolean fact is written (engine defect, filed as T-433).** `absRiseMet: SetValue: $$.rise48h >= absRise` with `rise48h` absent writes `absRiseMet = 0`, and `IsDefined(...)` gives true. The specification says the opposite: under U the event is not created. Because of this, the first creatinine of an admission gets `assessment = partial` instead of `notAssessable`, and `stageScr = 0` instead of "not assessable" — this hits G5 directly. Workaround until fixed: `IsDefined($$.rise48h) ? ($$.rise48h >= …) : undefined`. The same applies to all boolean inferences over incomplete data (`rec*`).

*Update of 5 November 2026: fixed in the engine (D-182).* "Unknown" is no longer written. An inference that has become unknown is withdrawn (except `Immutable`), `IsDefined(U)` = "no". Repeat run of `run.cjs`: scr-1 has `assessment = notAssessable`, `stageScr` and `absRiseMet` are not written. The workaround is no longer needed. If an inference needs to be "frozen", use `Condition`, not an `undefined` branch.

**D3. Intermediate values within a batch.** In authoring, gates and recomputation run row by row. Therefore:

- the batch example from §6 is rejected: `value` comes before `observedAt`, and the `Condition` on `value` requires the time. Row order is part of the adapter contract;
- derived values are computed before the batch is fully written. `uo6h` is first computed without its own value (0.238 → 0.286), `stageScr` goes `0 → 1`, `assessment` goes `notAssessable → partial → complete`.

The cure is a condition on the observation's own derived values: `Condition: IsDefined($$.value)`. In window filters, candidates are taken only with `IsDefined($$It.value)`.

**D4. A false transition "to stage 0".** At case birth there is no evidence yet, and `stage = Max(…, 0) = 0` is written as a transition with an empty `Cause` and `recognizedAt`. `Condition: IsDefined($$.onsetAt)` on `stage` is needed.

**D5. Repeated case birth from old observations.** As soon as `N1` resolved, the condition "no open case" became true for all earlier positive observations (scr-3…5). In addition, their `caseLabel` and `openCase` texts were recomputed to `N2`, and the batch fired. The result was an empty case `AKI P1 N2` with stage 0, born from a clock tick. Needed:

- the birth condition `observedAt > the patient's last resolvedAt` (in other words, after the `lowerLimit` of the next case);
- compute `caseLabel` only on positive observations.

Ss1 in a listener agent solves this more naturally.

**D6. `stageObservedAt` with `Immutable` is not revised by a late result of the same stage.** `recognizedAt` is immutable by meaning: it is the moment of recognition. `stageObservedAt`, however, is an inference on the observation scale, and a late, earlier result should shift it. I propose removing `Immutable` from it: the revision will remain in the history.

**D7. The statements about the model version and `RuleSource` in Ss9 and §7 are wrong.** `Cause` contains no model constraint events: only the values that were read are collected there. The `Model` field of a derived event contains the model individual (`Model Creatinine`), not the rule revision. `RuleSource` is linked to the inference only by the `ruleRef` string. The binding to the version rests on the graph being re-run on every version — this is correct, but the diagram in §7 must be fixed: remove the lines `Cause: model event…` and `RuleSource` as a cause. A good consequence of ⚠1: a change of an `AKI Settings` parameter is visible in `Cause` directly.

**D8. A case is born only from creatinine.** Oliguric AKI without a creatinine rise (`stageUo ≥ 1`) and a case that started with RRT do not give birth to a case, and `onsetObservation` looks only at creatinine. In the `perf` run, stage 2 by urine output was already present at hour 60, while the case appeared only with the creatinine at hour 84. For G1/G2 this is a systematic discrepancy with the KDIGO reference implementation. Birth and onset need to be generalised to "any observation with stage ≥ 1".

**D9. Body weight is taken as "the latest as of now".** `Patient.weightKg` is the latest weight by `observedAt`, and all earlier urine output calculations are recomputed when a new weighing arrives. This is both a revision of history and the substitution of a later weight into early windows. It is more correct to take the weight as of the observation time: the latest with `observedAt ≤ $.observedAt` (if absent — the first one, flagged in `basis`).

**D10. Definition decisions that must be synchronised with the reference implementation before the run** (otherwise a discrepancy will be attributed to the mechanism):

- urine output: the average over the window (sketch) or "every hour below the threshold";
- the anuria criterion ≥ 12 h for stage 3 is missing in the sketch;
- rolling `min7d`: after 7 days of elevated creatinine the baseline rises by itself. For the case this is closed by `caseBaseline`, but not for the stages of individual observations;
- exclusion of patients on chronic dialysis;
- `creatinineEvidence` includes the last negative observation (the `onsetNotBefore` boundary). Is this a deliberate choice or not?

**D11. History noise of `Multiple` relations.** When the set changes, `creatinineEvidence` deletes and re-adds the elements that did not match the previous list by order (clarified from the code: the update goes by the matching prefix of the list, and most of the noise is intermediate recomputations within a write, see 06, Pp1) (in the run with a late result, 9 events for 4 members). Therefore the moment an observation is assigned to a case (G1) must be taken as its first appearance, not as the last event.

**D12. Minor points:**

- `Model RRT` and `Model Nephrotoxic` have no gate on `availableAt` and no `Immutable`, so rule 2 of the domain validator does not apply to them in its current wording;
- two vocabulary versions of the method: `imputed` (observation) and `MDRD75` (patient);
- `caseLabel` is recomputed on all of the patient's observations with every new case.

## Confirmed as correct

- **An observation as an individual**, not a `Multiple` value — matches D-181 (measurement series are measurement individuals; the question T-315/T-413 about collapsing identical values is closed).
- **Do not use Seq for clinical intervals** — correct (D-180: Seq records the order in which graph facts appear, not clinical time).
- **The clock as domain data with a monotonic `ValueCondition`** works. Ticks are needed and give `resolvedAt` by the retention horizon.
- **Windows via queries with `DateDiff`** are expressible: T3 is not needed before building the model. The bottleneck is speed, not expressiveness.
- **Replay mode for the application, authoring for the data** — correct. Take D3 into account (row-by-row gates).
- **Two scales** (`stageObservedAt` by observation, `recognizedAt` by clock) are reproduced. The delay in the run equals the laboratory delay (2–3 h).
