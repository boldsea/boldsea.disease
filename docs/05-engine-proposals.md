# Engine proposals following the AKI model

*Translated from the Russian original, which is not published in this repository.*

*What would simplify observation models in BSL: problem, workaround in the model, proposal, probe*

5 November 2026 · to [02-implementation-in-bsl.md](02-implementation-in-bsl.md) and [04-step-0-check.md](04-step-0-check.md) · addressed to the `eventflow-core` engine developer

---

## Why this document

The AKI v2 model (`model/aki-course.bsl`) works and has been checked, but a noticeable part of it is workarounds for engine behaviour, not clinical logic. Of the 314 lines of the model body (without declarations and comments), about 60 exist only for workarounds. Even more is the length of conditions that have to be repeated. Observation models for other diseases (sepsis, heart failure, diabetes) will be built the same way: series of measurements, time windows, inferences on each measurement, a case born from the stream. So the fixes will pay off beyond this model.

Each proposal comes with a probe: a minimal model that does not depend on AKI. The probes are collected in `probe/engine-checks.cjs`:

```bash
node probe/engine-checks.cjs
```

```bash
node probe/engine-checks.cjs E1 E3
```

On the `eventflow-core` 1.1.0 build of 2 November 2026, 10 of 11 probes fail. E11 is a control: it confirms something that already works as it should. A proposal is implemented when its probe passes.

**None of this blocks the PoC:** the workarounds work and were checked at step 0. A sensible order is to do the proposals in parallel with steps 1–3 of the plan and simplify the model before step 4, when it is frozen.

## Summary

| No. | Proposal | Probe | Priority | What leaves the AKI model |
| --- | --- | --- | --- | --- |
| Pp1 | Inferences of a write to a fixed point; `Multiple` by difference | E1 | **High** | The row-order contract, conditions on `value`, the `n48h`/`n7d` counters, readiness conditions, the "last value in a write" rule, noise from evidence relations |
| Pp2 | Recompute a window only for those whose window the event fell into | E2 | **High** | `recalcHorizon` and the freeze condition on every urine output inference; quadratic growth of time |
| Pp3 | The deciding observation in `Cause`; `MinBy`/`MaxBy` operators | E3, E4 | **High** | Paired "relation + value" properties; validator rule 7 |
| Pp4 | Reads from `Condition` separate from the causes of the value | E5 | Medium | Noise in `Cause` (counters, thresholds from conditions) |
| Pp5 | Individual creation on behalf of the engine, with expressions in fields, idempotent | E6 | Medium | `patientLabel`, `caseLabel`, three case birth blocks; the caveat to Ss1 |
| Pp6 | Local names (`Let`) and named model expressions | E7 | Medium | Repeated window queries and the birth condition (6 copies) |
| Pp7 | `IsDefined`/`IsUndefined` as total functions | E8 | Medium (silent error) | The workaround in `onsetAt` and a hazard for a model built by an LLM |
| Pp8 | `#` inside a string literal is not a comment | E9 | Low | A trap at load time |
| Pp9 | `Median`, `Pow` | E10 | Low | MDRD calculation in the adapter; mean instead of median |

---

## Pp1. Inferences of a write to a fixed point

**Problem (D3, D11).** A write of several rows is processed row by row. Derived values touched by a row are computed from the graph state before the current wave. So an inference that depends on several inputs is first written from incomplete data and then replaced. In the AKI model this gave `assessment: notAssessable → partial → complete`, `stageScr: 0 → 1` and 6 h urine output without its own value within one creatinine write. A `Multiple` relation deletes and re-adds its elements on every change of the set: 9 events for 4 members.

Probe E1: model `a = v * 2`, `b = IsDefined(a) ? "full" : "partial"`. One write `v: 3` gives `b: partial(replaced) → full`.

**Workaround in the model.** Five tricks, all for one purpose:

```bsl
# 1. Row order of a write is an adapter contract: value last
# 2. First derived values only after value
: Relation: priorMinObservation
:: Condition: IsDefined($$.value)
# 3. Candidate counters, only for the readiness condition
: Attribute: n48h
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h))
# 4. Readiness condition: all derived inputs already derived (repeated three times)
: Attribute: assessment
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)
# 5. Analysis rule: revision is only the last value of a property within a write
```

The check `IsDefined(x) == IsDefined(y)` did not help precisely because of computation from a snapshot. Counters written in the first wave had to be introduced.

**Proposal.**

1. A write (an authoring batch) is applied as a transaction. First all rows of the batch are written, then derived values are computed in topological order of the dependency graph to a fixed point. **Only the final value** of each property for the batch goes into the graph. Gates (`Condition` on the rows being written) are checked against the state after all rows of the batch, not row by row. Then row order stops being a contract.
2. A `Multiple` relation computed by `SetValue` is updated by difference: new elements are added, departed ones are removed, the remaining ones are not touched.
3. On cycles or when the iteration limit is exceeded: a diagnostic with the dependency path, not a silent write of an intermediate value.

**Result.** The model loses the conditions on `value` (for the properties where they are needed only for this), `n48h`, `n7d` and the readiness conditions. The adapter contract loses row order, the analysis loses the "last value in a write" rule. The moment an observation is assigned to a case again equals the add event.

```bsl
: Attribute: assessment
:: SetValue: (IsDefined($$.ratio) && IsDefined($$.absRiseMet)) ? "complete" : (IsDefined($$.ratio) || IsDefined($$.absRiseMet)) ? "partial" : "notAssessable"
```

**Design question.** Whether to keep intermediate values for debugging. I propose not to write them to the graph, and to return them in the batch trace when needed.

## Pp2. Window recomputation only for those affected

**Problem (⚠7).** A new observation triggers recomputation of window queries for all earlier observations subscribed to the model. This holds even if the new event does not fall into their window: the window looks into the past from the anchor. By profile, the time goes to `filterTruth`, `navigateProperty`, `getRestrictionValue`. In the AKI model, 96 h of hourly urine output without the workaround took 113 s, and the time per day grew 1.6 → 12 → 35 → 65 s.

Probe E2: 6 h window, Count over the model. The mean cost of a write for the first 40 observations is 12 ms, for the last 40 (of 160) it is 436 ms, a growth of ×35.

**Workaround in the model.** The inference is frozen 2 h after the observation's availability time:

```bsl
: Attribute: uo6h
:: Condition: IsDefined($$.value) && DateDiff(@("Sim Clock").now, $$.availableAt) <= @("AKI Settings").recalcHorizon
:: SetValue: …
```

The condition is repeated on five properties, and an expert parameter was added that has nothing to do with medicine. On top of that, each clock tick re-checks these conditions on all urine output hours. With the workaround it is 8.5 s for 96 h, but growth on long admissions remains (≈ +1 s for each following day).

**Proposal.** Two levels, can be done in turn.

1. **Pruning subscribers by filter.** When a candidate event arrives, recompute a subscriber only if the candidate passes the query filters that depend only on the candidate and the subscriber's anchor (`t <= $.t`, `DateDiff($.t, $It.t) < W`, `patient == $.patient`). The other filters are checked as now.
2. **An index on `DateTime`** within a model (and on the `patient` link). A range query "model M, link = X, time in [a, b]" should cost O(log n + k). It is convenient to make it an explicit primitive:

```bsl
:: SetValue: Count(Window($Model == "Model UrineOutput", patient == $.patient, observedAt, $.observedAt, -@("AKI Settings").uoWindow1, 0))
```

**Measurement on short sets (6 November 2026, `bench/README.md`, engine with package B).** Package B removed the recomputation of creatinine windows (−84 % on a long admission). Now the time is set by the urine output windows: they are written as `Sum($(…).value)`, and B does not prune them (T-435). For a synthetic patient with 265 hours of urine output, `uo6h`, `uo12h` and `uo24h` are called 625,738 times each, although all hours are frozen: about 25 µs per call, almost one condition check. That is 79 % of the time. Pruning subscribers whose condition is irreversibly false, and window subscribers the event does not concern, would give the main remaining gain.

**Addendum from the MIMIC demo.** A condition that reads the clock subscribes the property to every tick. If such a condition sits on the inferences of all urine output hours, every tick re-checks them all, and the cost grows as "ticks × observations". The freeze had to be moved into a one-off fact `uoFrozen` (`Immutable`), which reads the clock only until it is set. A proposal within Pp2: a condition that has become false on an `Immutable` inference, or is marked as irreversible, drops its clock subscription.

**Result.** `recalcHorizon` and the five freeze conditions go away, and a late write is recomputed without a horizon limit. The cost of a write does not depend on the length of the history: this is the E2 criterion.

## Pp3. The deciding observation in `Cause`, `MinBy`/`MaxBy`

**Problem (⚠1, D7).** Everything read during computation goes into the `Cause` of a derived event. This includes `observedAt` and `patient` of all candidates, including those rejected by the filter, and `value` of all selected ones. Which observation gave the minimum cannot be seen from `Cause`: `priorMin48h` had 11 causes. For traceability, the main thesis of the PoC, this is noise.

Probe E3: `m = MinOf(48 h window).v` on four observations. The `Cause` of `o4.m` has o1, o2, o3 (7 events), although only o3 is deciding.
Probe E4: there is no `MinBy` operator.

**Workaround in the model.** A pair "relation to the selected observation + its value" and validator rule 7:

```bsl
: Relation: priorMinObservation
:: Condition: IsDefined($$.value)
:: SetValue: First(OrderBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h), $It.value))
: Attribute: priorMin48h
:: SetValue: @.priorMinObservation.value
```

There are three such pairs: `priorMin48h`, `baselineMin7d`, `weightKg`. The chain for a human is built from relations, while `Cause` stays a full audit.

**Proposal.**

1. Operators `MinBy(coll, key)`, `MaxBy(coll, key)` (and also `FirstBy`/`LastBy` as sugar over `First(OrderBy(…))`) that return an **element**.
2. Separate the **deciding** causes and the **read** ones in an event. For `MinOf`/`MaxOf`/`MinBy`/`MaxBy`/`First`/`Last` the deciding one is the selected element and its key. For `Count`/`Sum`/`Avg`, all elements. For a ternary expression, already now only the evaluated branch. What was read (filters, rejected candidates) goes into a separate field, for example `Read`, or only into the trace.

**Result.**

```bsl
: Attribute: priorMin48h
:: SetValue: MinOf(Window(…48 h…).value)     # Cause: the deciding observation and its value
```

Grounds relations stay where they are needed as a domain fact (`onsetObservation`), not for traceability.

## Pp4. Reads from `Condition` kept separate

**Problem.** Values read in `Condition` go into `Cause` together with the causes of the value. For `stageScr` in model v2, `Cause` contained `n48h` and `n7d`, service counters of the readiness condition.

Probe E5: `y` with `Condition: $$.flag == 1` and `SetValue: $$.v + 1`. `Cause` has both `v` and `flag`.

**Proposal.** A separate event field `Guard` for reads from `Condition` and `Permission`. `Cause` = what the value was computed from. Both fields are kept for audit; the UI shows them differently: "because" and "provided that".

## Pp5. Individual creation by the engine

**Problem (⚠3, D5, Ss1).** A `DataType: BSL` batch is executed on behalf of the initiating session (D-159). The AKI case "belongs" to `feed` or, if the birth was triggered by a tick, to `clock`. In a batch only property values of the current individual can be substituted (`$.caseLabel`), so computed fragments of the batch first have to be written as separate properties.

Probe E6: an individual created by a batch on a write from `feedx` gets the actor `feedx`.

**Workaround in the model.** On each of the three sources (creatinine, urine output, RRT), three properties, 39 lines in all:

```bsl
: Attribute: patientLabel
:: Condition: $$.stageScr >= 1
:: SetValue: @.patient.$Value
: Attribute: caseLabel
:: Condition: $$.stageScr >= 1 && Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= $.observedAt)) == 0
:: SetValue: Concat("AKI ", $.patientLabel, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1))
: Attribute: openCase
:: Condition: <the same condition>
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel
    : Model: Model AKICase
    : patient: $.patientLabel
```

**Proposal.**

1. An individual and properties created by a batch from `SetValue` are written by `engine`, with the `Model` field = the model whose `SetValue` fired. The initiator is kept in `Cause` (as the write that triggered the firing), not in `Actor`.
2. Expressions directly in batch fields: `{{ @.patient.$Value }}` or other markup, without intermediate properties.
3. Idempotent creation by key: "ensure an individual of model M with key K". A repeat with the same key creates no duplicate, as already now with the same label (⚠3), but the key need not be the label. Then the episode number need not be computed in advance.

**Result.** One birth block per model (or one shared block, if Pp6 exists), without helper properties. Ss1 "the model makes all inferences about the case" holds without a listener agent.

## Pp6. `Let` and named expressions

**Problem.** There is no way to name a subexpression. The urine output window query is written twice in one expression (for `Count` and for `Sum`), three times for the 6/12/24 h windows. The condition "no open case and no case that ended later than the observation" is repeated six times in three models. The fields common to all observation models (`patient`, `observedAt`, `availableAt`, `value` with gates) are repeated in each model.

Probe E7: `Let` is not recognized.

**Proposal.**

1. `Let($name, expr, body)`: a local name inside an expression.
2. Named expressions at application or model level, for example `Expression: Individual: noOpenCase` with anchor parameters. Called like functions.
3. (Optional.) A model fragment included in several models of one concept: observation fields and gates written once.

**Result.**

```bsl
: Attribute: uo6h
:: SetValue: Let($w, Window(…6 h…), Count($w) >= @("AKI Settings").uoWindow1 / 3600 ? Sum($w.value) / ($$.weightKg * @("AKI Settings").uoWindow1 / 3600) : undefined)
```

## Pp7. `IsDefined` and `IsUndefined` as total functions

**Problem.** `IsUndefined(@.onsetIntervention.startedAt)` with an undefined link gives U, not "yes". Because of this the whole `onsetAt` expression was silently not written, and the case was left without an onset and without a stage. The error is silent: no diagnostic, no event. For a model an LLM builds from a protocol, this is the most dangerous class of errors.

Probe E8: `IsUndefined(@.ref.v)` and `IsDefined(@.ref.v)` with an empty `ref` give `null`.

**Workaround in the model.** Check the link separately: `IsUndefined($$.onsetIntervention)`.

**Proposal.** `IsDefined`/`IsUndefined` return "yes"/"no" for any path, including one that breaks off at an undefined link. This is consistent with the 3VL specification: a definedness check is exactly the way to get out of U. In addition, a validator warning if a `SetValue` expression can give U for all inputs.

## Pp8. `#` inside a string literal

**Problem.** In the model text, `#` inside a string is read as the start of a comment: `Concat("AKI ", $.patientLabel, " #", …)` breaks loading (`E_EXPRESSION_UNBALANCED_QUOTES`). In an expression evaluated directly, the same literal works. This was the first of three fixes without which the sketch would not load.

Probe E9.

**Proposal.** A comment starts with `#` only outside quotes.

## Pp9. `Median` and `Pow`

**Problem.** The outpatient baseline in the literature is a median, while the model uses a mean, and the choice has to be noted in `RuleSource`. The estimated baseline by MDRD (back-calculation at GFR 75) needs a power and has been moved to the adapter, so the rule lives outside the model and outside traceability.

Probe E10. Both operators are already marked as gaps in `bsl-operators-reference-and-gaps.md`.

**Proposal.** `Median(coll)`, `Pow(x, y)` (and `Exp`/`Ln` for kinetic formulas).

---

## Already works, no change needed

- **`DateTime` format.** A write in a non-canonical format (`2150-03-01T05:00:00Z` without milliseconds) is rejected with `E_DATATYPE`, probe E11. Text comparison is therefore safe: an adapter error shows up as a rejected write, not as a silent wrong comparison. Concern ⚠4 is withdrawn.
- **Windows via `DateDiff`** are expressible: temporal operators (T3) are not needed for expressiveness. Pp2 is about speed, not expressiveness.
- **"Unknown" is not written** (D-182), ternary expressions put only the evaluated branch into `Cause`, `AKI Settings` parameters do go into `Cause`.
- **The clock as domain data** with a monotonic `ValueCondition`, and ticks for "after time has passed" inferences.

## Infrastructure (not the model)

It does not get in the way of runs (the replayer works on the in-memory engine), but it is needed to run and show things on the stand:

- writing via MCP on behalf of a given actor (T-149);
- resetting the graph, or a separate graph per patient, via MCP;
- loading a replayer export (`replayer/`, format in its README) into the stand to show chains (T8).

## Order of work

1. **Pp7, Pp8**: small fixes that remove silent errors. Right away.
2. **Pp1**: the largest simplification of models; touches the reactivity core, needs regression on existing applications.
3. **Pp2**: speed on long series; level 1 (pruning by filter) without new language constructs.
4. **Pp3, Pp4**: traceability; together with `Cause` visualization (T8).
5. **Pp5, Pp6, Pp9**: expressiveness.

After Pp1–Pp3 the AKI model is simplified before step 4 of the plan. The criterion: all `engine-checks.cjs` probes pass, and the model probes (`run`, `late`, `perf`, `step0`) and the replayer test stream give the same inferences on the simplified model.
