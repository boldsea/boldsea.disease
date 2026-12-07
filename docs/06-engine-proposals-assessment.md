# Assessment of the engine proposals

*Translated from the Russian original, which is not published in this repository.*

*Feasibility, resources and work plan for document [05-engine-proposals.md](05-engine-proposals.md)*

5 November 2026 · checked against the `eventflow-core` code (main, after commit `294d6f4a`, D-182) and with the probes `probe/engine-checks.cjs` · refined from [08-stand-model-check-report.md](08-stand-model-check-report.md) and model v2.1 (Pp5.2, Pp7, Pp8, infrastructure, new Pp10)

---

## Summary in three lines

- **Everything is feasible**, but three proposals as currently worded contradict decisions already taken: Pp1 (gates "after the whole batch" — D-171), Pp5.1 (author `engine` — D-159) and the separate fields `Guard`/`Read` in Pp3/Pp4 (the `cause` contract — D-068). They need to be reworded, or new decisions taken.
- **Minimal fixes** (Pp7, Pp8, Pp9, `MinBy`/`MaxBy`, cleaning condition reads out of `cause`, level 0 from Pp2) — about 2.5 executor sessions and not a single new architectural decision.
- **The full list** — 19–27 executor sessions and 5 architect decisions (with Pp10 on fractional numbers, found in report 08). The most expensive and risky part is Pp1: it is the core of reactivity.

Probe on the current build: 10 of 11 fail. D-182 yesterday did not close E8 — the cause is different (see Pp7).

## Overview

"Session" — one executor session against a spec: code, tests, specification edit.

| No. | Feasibility | Conflict with decisions | Minimum | Full |
| --- | --- | --- | --- | --- |
| Pp7 | Yes, trivial | No | 0.2 | 0.2 (+0.5 for the validator warning) |
| Pp8 | Yes. The `\#` workaround already works | No | 0.1 (document `\#`) | 0.3 |
| Pp9 | Yes (+ `Union` of any number of arguments) | No | 0.5 | 0.5 |
| Pp10 | Yes | Yes, a decision on the meaning of `Numeric` is needed | — | 1–2 |
| Pp3 | `MinBy`/`MaxBy` — yes; "deciding cause" — yes, but with a limitation | The `Read` field — D-068 | 0.7 (`MinBy`/`MaxBy`) | 3 |
| Pp4 | Yes | The `Guard` field — D-068 | 0.3 (condition reads not in `cause`) | 1.5 |
| Pp2 | Yes, in levels | No | 0.5 (level 0) | 4–5 |
| Pp1 | Yes, but not as worded in the document | D-171 §1 | — | 4–6 |
| Pp5 | Partly works already | Pp5.1 — D-159 | 0.3 (batch `cause`) | 3–4 |
| Pp6 | Yes | No, but `Expression` is a new language construct | — | 3–5 |
| **Total** | | | **≈ 2–2.5** | **≈ 19–27** |

## By proposal

### Pp7. `IsDefined`/`IsUndefined` as total functions

**Diagnosis refined.** The issue is not the "unknown" (U) of three-valued logic, which D-182 closed. `@.ref.v` with an empty `ref` is a strict miss: navigation along the relation throws an exception instead of returning "no value". The exception passes straight through `IsDefined` and aborts the whole expression. That is why `IsUndefined(@.ref.v) ? 5 : 6` also gives "no result".

**Fix.** `IsDefined`/`IsUndefined` catch a strict miss in their argument. This is a few lines in `kernel/eval.ts` and a test, and it is exactly the point of the function: "a definedness check is the way out of undefinedness". No architect decision is needed: this is a refinement of D-182. There is one risk: in existing applications an expression like `IsDefined(@.x.y) ? … : …`, which now silently writes nothing, will start producing a value. Before the fix, such places in `applications/` must be searched for.

**The same class of error recurred in v2.1 (F2 of report 08).** A strict `$.caseBaseline` inside `Filter` for a case without a positive creatinine aborted the whole `lastAbnormalAt` expression, and the case was never resolved — again without diagnostics. So a silent strict miss is a systemic trap, not a one-off. I therefore raise the validator warning from "optional" to part of package A: a strict read (`$.`, `@.`) of a property that may be unset, inside `SetValue` or `Filter`, gives a warning advising the soft `$$.` under `IsDefined`. Another ≈ 0.5 session.

### Pp8. `#` in a string literal

**Now.** A comment is `#` after a space. The `\#` escape already works: `Concat("AKI", " \#", "1")` loads and gives `AKI #1` (checked in memory and on the stand via `dryRun`). But it is not described in the specifications.

**Where the problem is and where it is not (refined by report 08).** Only `#` inside a string literal in a single-line expression breaks: `E_EXPRESSION_UNBALANCED_QUOTES`. A line of the body of a multi-line template `DataType: BSL` that starts with `#` passes without escaping and is carried into the generated BSL code. The D-045 technique (`# $.command`) relies on this, and the tokenizer fix must not change it.

**Fix.** Minimum — describe `\#` in the specification. Full — the tokenizer does not start a comment inside double quotes. Apostrophes must not be taken into account: otherwise in ordinary text (`John's # comment`) the comment will be swallowed.

### Pp9. `Median`, `Pow`, `Exp`, `Ln`

A small change following the pattern of `MinOf` and `Min`/`Max`. Each function touches 6 places: the parser, the AST, the evaluator, the axis check, dependency extraction and the grammar. The gaps are already recorded in `bsl-operators-reference-and-gaps.md`.

In the same group — `Union` of any number of arguments. It now takes exactly two, and in v2.1 (F4) a union of three sources had to be written as a nested `Union(Union(…), …)`.

### Pp10. Comparison of fractional numbers (new, from F11 of report 08)

**Problem.** `Numeric` is stored as text, but the kernel computes in binary floating point. So 1.2 − 0.9 = 0.29999…, and the comparison `>= 0.3` gives "no" for a rise of exactly 0.3. The reference implementation compares with a tolerance, the model does not. The result was a direct divergence from the reference implementation at threshold values — exactly where it matters most clinically.

**Workaround in v2.1.** A `tolerance` parameter in `AKI Settings`, subtracted in five threshold comparisons. This is a workaround of the same kind as the others: it has to be remembered in every new comparison, and an LLM building the model will forget it.

**Engine options, a decision is needed:**

- **(a) Decimal arithmetic for `Numeric`.** Values arrive as text anyway, so addition, subtraction and comparison can be done without binary error. Division needs a precision rule. This is the honest solution: "1.2 − 0.9 = 0.3", as written. It will take ≈ 1.5–2 sessions: arithmetic, the `Sum`/`Avg` aggregates, tests on all applications.
- **(b) Comparison with a tolerance.** `==`, `>=` and the rest compare `Numeric` with a relative tolerance. Cheaper (≈ 0.5–1 session), but equality becomes fuzzy, and that is a semantic caveat in the specification.

I recommend (a). After it, the `tolerance` parameter leaves the model. `Money` and `Integer` have no problem: they are integers.

### Pp3. The deciding observation in `Cause`, `MinBy`/`MaxBy`

- **`MinBy`/`MaxBy`/`FirstBy`/`LastBy`** — a small change following the pattern of `OrderBy` (which already has the `$It` binding). On its own it removes `First(OrderBy(...))` from the AKI model.
- **Only the deciding cause.** The engine now collects `cause` as one flat set: "everything that was read". For `MinOf(window.v)` the reads happen before the winner is known, and they cannot be sorted out afterwards. The realistic path is a separate collection of reads for each element inside `MinBy`/`MaxBy`/`First(OrderBy)`. Then `cause` keeps the winner and its key. For `MinOf(...)` in general this will not work unless it is rewritten via `MinBy`. Full tracing of values through the whole expression is a major rework of the evaluator (≈ 2.2 thousand lines); I do not recommend it.
- **Conflict.** Under D-068 `cause` is everything that took part in the computation. If only the winner is kept there and the filter reads (the discarded candidates) are removed, a new record refining D-068 is needed. Technically a new field is cheap (≈ 15 places in the code). `cause` is not part of the event identifier hash, so identifiers do not change. P2P and server persistence carry the field automatically.

### Pp4. Reads from `Condition` kept separate

- **Minimum, within D-068.** Reads of `Condition`, `ValueCondition` and `SetValue` are now collected into one set. D-068 says that `cause` includes events "whose values took part in the computation", and a condition does not take part in computing the value. If a separate collector is set up for conditions, that is about 10 lines. Condition reads are then simply not written.
- **Full.** The `Guard` field — the same new field as in Pp3 ("given that" next to "because"). A decision is needed. A related task — T-112, phase 2 (causes of acts opened by a condition).

### Pp2. Recomputing windows only for those affected

**Confirmed.** Any write to any individual of the model queues a recomputation of all N subscribers, each with a full pass over the model. That gives O(N²) per write. Worse, the `Count` write of a new observation itself wakes all N again.

- **Level 0** (≈ 0.5 session): do not wake a subscriber if the written property is not read on the candidate side in its query. Removes the "second wave" from writing the inferences themselves.
- **Level 1** (1.5–2 sessions): at subscription time, extract from the filter the conditions that depend only on the candidate and the anchor (`t <= $.t`, `DateDiff(...) < W`, `patient == $.patient`). On a write, check them before recomputing. Subtle points: a candidate may leave the window (check both the old and the new value), deletions. Do not prune in complex cases: `$$$`, traversal along relations, nested queries, `Now()`, `Seq`. No new language constructs are needed.
- **Level 2** (2 sessions): an index by `DateTime`/relation value within the model and recognition of ranges in the query plan. Speeds up every computation but does not reduce the number woken. It makes sense only together with level 1. An explicit `Window(...)` primitive is not required: the planner can recognise a range in an ordinary filter.

### Pp1. Write inferences up to a fixed point

**Why intermediate values appear.** There are two causes, not one:

1. Recomputation happens after each event, not after each line. On the first event of the write, `b` is computed already when the individual is created, before `v`.
2. The cascade is not topological. Even in replay, where under D-171 recomputation is deferred to the end of the batch, probe E1 gives `v=3 | a=6 | b=partial | b=full`: `b` is computed before `a`.

**The proposal as it stands contradicts D-171 §1 and breaks applications.** "Gates are checked against the state after all lines" was already rejected by D-171: "choosing something still open" is refuted by the very fact of the choice. In addition, gates read inferred values. In the rental application the tenant's and the landlord's signatures are written in one write, and the gate of the second signature waits for `status == "PendingLandlord"`, inferred from the first. If recomputation is deferred to the end of the batch, both lines will be rejected.

**The rewording I recommend.**

- Gates are checked line by line, against the current state with inferred values — as now.
- The batch is computed in a draft layer: a child store, the same mechanism as `dryRun`.
- Only the result is written to the graph: for each slot — the last value. Causes that pointed to intermediate events are reassigned to the final ones.
- Within the cascade — topological order. This alone will also reduce the work.

**What needs a decision in the spec:**

- An `Immutable` inference now "captures" the first value. In the draft layer the first one may be intermediate. A rule is needed: capture by the batch result.
- `Multiple`. The document says "deletes everything and adds again". In fact the update goes by the matching prefix, keeping order: 9 events for 4 members come mostly from intermediate recomputations, not from the algorithm itself. Switching to set comparison loses the order of values and overlaps with the open T-413. I recommend not changing it: after the draft layer the problem mostly goes away.
- A cause pointing to an intermediate event of a nested property.
- A cycle. There is now only a limit of 10,000 iterations: after it — a console warning and the queue is dropped, that is, a silent loss. Diagnostics with the path are needed.

**Resources.** An architect decision, a spec, then 3–4 sessions with regression on all applications. Plus 1 session for topological order, which can be done earlier. There are currently no tests for "gates read an inference from the same write" — they must be written first.

### Pp5. Creation of an individual by the engine

- **Pp5.2 partly works already.** The batch template substitutes paths, including `@.patient.$Value`: checked, `Case-Ivanov` is created. In v2.1 (O4) `patientLabel` was removed, and this was confirmed on the stand on all three birth sources. The episode number (`Count(...) + 1`) cannot be expressed as a path. It needs expressions in the template, `{{ … }}` on top of the existing `Template` — about 1 session.
- **Pp5.1 contradicts D-159.** D-159 deliberately makes the author of an automatic batch the actor of the initiating session, and an autonomous agent names its actor explicitly. The `model` field of an event means the individual's model, not the model whose `SetValue` fired — it must not be changed. What can be done without a new decision: batch events are now written with an **empty** `cause`. Writing the triggering event into `cause` is directly in line with D-068 (≈ 0.3 session), and the link "the case was born from an observation" will become visible in the graph. If a non-human author is needed, a new record with `Replaces: D-159` (partially) is needed. One option is to declare the actor on the model, following the pattern of `: actor:` on `Agent`.
- **Pp5.3, idempotency by key.** Repeating a header with the same label already does not create a duplicate. "A key other than the label" is a new concept: it needs design, 1–2 sessions.

### Pp6. `Let` and named expressions

- **`Let`** — about 1 session. Variables `$x` are already parsed, but they are now string-only. Local names with a value of any type and scope checking are needed.
- **Named expressions** with parameters and **model fragments** are new language constructs (2–3 and 2+ sessions). This is a language decision, not an engine fix. I propose deferring it until the end of the PoC.

### Infrastructure

Report 08 showed that on the stand it is already possible both to write as `feed`/`clock` and to reset the graph:

- the actor is switched by the CommandBar command (`targetActor`), after which `commit` writes as that actor;
- the graph is reset with `ResetAgent`.

For the PoC this is enough. T-149 stays open, but it is about something else: the real identity of several external clients of a node, not one analyst switching actors. Loading the replayer export into the stand is a stand task, outside this assessment.

## Implementation plan

I recommend not one big spec but **five packages**. Each package is a spec for a separate executor session. The acceptance criterion is the corresponding `engine-checks.cjs` probes plus the full set of kernel tests. The order is set by which files a package touches: two executors must not edit the same files at the same time.

| Package | Contents | Decision needed? | Files | Sessions | Can run in parallel with |
| --- | --- | --- | --- | --- | --- |
| **A. Small language fixes** | Pp7 with the strict-miss warning, Pp8, Pp9 with multi-argument `Union`, `MinBy`/`MaxBy` | No | `kernel/*`, BSL tokenizer, validator | 1.5–2 | B |
| **A′. Fractional numbers** | Pp10 | **Yes** (decimal arithmetic or tolerance) | `kernel/eval.ts` | 1.5–2 | B; after A (same file) |
| **B. Window speed** | Pp2 levels 0 and 1, level 2 later | No | `reactive-core`, `subscription`, `slot-extractor` | 2 (+2) | A |
| **C. Write transaction** | Pp1: topological order, draft layer, final values | **Yes** (gates, `Immutable`, `Multiple`, cycles) | `reactive-core`, `semantic-bsl-flow-v1-runtime`, `storage` | 4–6 | — (after B: same files) |
| **D. Traceability** | Pp4 minimum and batch `cause` (can be done at once); deciding cause, `Guard`/`Read` fields | **Yes** (refinement of D-068) | `reactive-core`, `StorageAdapter`, event format | 0.5 + 3 | after C (reassignment of causes) |
| **E. Expressiveness** | `{{ }}` in the template, creation key, Pp5.1, named expressions, fragments | **Yes** (D-159, language) | BSL controller, parser | 5–8 | after the PoC |

**How to launch.**

1. **Now:** A and B — two parallel executor sessions on short specs. The minimum from D (`cause` without condition reads, `cause` on the batch) goes into session B, same files.
2. **In parallel:** one design session for C with the architect — a spec with the branch points, decision `D-NNN`. Then an executor.
3. **After steps 1–3 of the PoC plan:** D in full, together with `cause` visualisation (T8).
4. **After the PoC:** E.

The minimal set (A + level 0 from B + the minimum from D) — about 2.5 sessions — closes probes E4, E5 (in the variant "condition reads are not written"), E8, E9, E10. It speeds up E2 noticeably, but not to the ×2 criterion — that needs level 1. The AKI model becomes simpler at once: the `onsetAt` workarounds, the caveat about the median, `First(OrderBy(...))` and nested `Union` go away (`patientLabel` was already removed in v2.1). With A′, `tolerance` goes too. The main simplification (readiness conditions, counters, `recalcHorizon`) comes only with C and B.

## On the architectural proposals of report 08

**A1 (`inputsReady` instead of three copies of the readiness condition).** The report's concern is justified. Intermediate values arise because recomputation happens after each event of a write (see Pp1). If the fact is written as `… ? true : false`, on the first event it will almost certainly write `false` and then replace it with `true`. Better to phrase it as `… ? true : undefined`: under D-182 "unknown" is not written, so there will be no `false` event, and if readiness disappears, the value is withdrawn by deletion. The conditions on the three nodes are `$$.inputsReady == true`. This does not cancel the `probe/late.cjs` check with event counting through `listEvents`.

**A2 (one birth node on `Patient`).** Until package B, every new recomputation on a patient reads three collections of observations, that is, it grows with the length of the history — exactly the cost that E2 measures. I recommend doing A2 after level 1 of package B, not earlier.

**F3 (intermediate `stageUo` with late weight)** cannot be checked on the stand: an event query shows only the current values. This is the D3/Pp1 case; it has to be measured in memory. Package C will remove it together with the rest.

## What is needed from the architect

1. **Pp1:** gates stay line by line (per D-171), and only the batch result is written to the graph. Do you agree with this rewording?
2. **Pp3/Pp4:** is a new event field (`guard`/`read`) with a refinement of D-068 acceptable, or are `MinBy` and cleaning condition reads out of `cause` enough?
3. **Pp5.1:** keep D-159 (the author is the initiator, the link to the observation goes through `cause`) or introduce a model author?
4. **Pp10:** decimal arithmetic for `Numeric` or comparison with a tolerance?
5. **Order:** launch A and B now?
