# Engine changes results

*Translated from the Russian original, which is not published in this repository.*

*What of [05-engine-proposals.md](05-engine-proposals.md) is already done in `eventflow-core`, how it is checked, and what can be removed from the AKI model*

Maintained as work proceeds · plan and assessment — [06-engine-proposals-assessment.md](06-engine-proposals-assessment.md) · task in the engine repository — T-434

---

## State as of 6 November 2026

| Package | Contents | Status | Decision | Commit in `main` |
| --- | --- | --- | --- | --- |
| **A** | Pp7, Pp8, Pp9, `MinBy`/`MaxBy` | **Done** | D-183 | `f07e7b5b` |
| **B** | Pp2 levels 0–1, Pp4 and Pp5 in minimal scope | **Done** | D-184 | `528eb2ff` (merge; code — `0f0f21cf`) |
| A′ | Pp10 (fractional numbers) | Awaiting decision | — | — |
| **C** | Pp1 (write transaction) | **Done** (stages 1–7): recalculation in dependency order, gate phase, single final computation, publication of the difference, global write queue. The T-438 speed reserves are done: AKI at the pre-package-C level (mimic-s 35.2 s against 35.6), node write ×0.5, application replay ×1.8 relative to pre-C (remainder — T-439); SPA field locking — separately | D-185 | `ddfb9411` |
| **T-435** | Narrowing `$(…).prop` to the property of the query candidates, cutting off candidate reads outside the filter | **Done**: AKI ×0.54–0.62 relative to `main` after T-438 (P0154 31.8 → 16.8 s), urine-output window wake-ups for P0154 1.42 M → 7 thousand; same inferences | D-184 (Update) | `508dcf2c` |
| D | Pp3 (deciding cause), a field for condition reads | Awaiting decision | — | — |
| E | Pp5.1, Pp5.3, `{{ }}` in a template, Pp6 | After the PoC | — | — |

The changes are in `main` of the `boldsea.loc` repository; they have not yet been pushed to the remote repository. The stand node will get them after a rebuild and restart.

## Probes `probe/engine-checks.cjs`

| Probe | What it checks | Before (1.1.0, 2 November) | Now | Closed by |
| --- | --- | --- | --- | --- |
| E1 | No intermediate values within a write | FAIL | **PASS** (stage 5; confirmed by the coordinator on `main`) | Package C |
| E2 | Write cost does not grow with history (≤ ×2) | FAIL: 12 → 436 ms, ×35 | FAIL by threshold: 1.3 → 2.8 ms, ×2.2 | B; remainder — T-436 |
| E3 | Only the decisive observation in `Cause` | FAIL | FAIL | Package D |
| E4 | `MinBy`/`MaxBy` | FAIL | **PASS** | A |
| E5 | `Condition` reads not in `Cause` | FAIL | **PASS** | B |
| E6 | The author of an individual from a package is not the initiator | FAIL | FAIL | Package E (contradicts D-159, a decision is needed) |
| E7 | `Let` | FAIL | FAIL | Package E |
| E8 | `IsDefined`/`IsUndefined` through an empty link | FAIL | **PASS** | A |
| E9 | `#` in a string literal | FAIL | **PASS** | A |
| E10 | `Median`, `Pow` | FAIL | **PASS** | A |
| E11 | A non-canonical `DateTime` is rejected (control) | PASS | PASS | — |

Total: 10 of 11 were failing, now 5.

## Package A — small language fixes (D-183)

| No. | What changed | Checked by |
| --- | --- | --- |
| Pp7 | `IsDefined`/`IsUndefined` give "yes"/"no" for any path. A break on an empty link (`@.ref.v`), an unknown variable, a strict `$.x` inside them is "no value", not a break of the whole expression | E8; core tests; an end-to-end test through a write |
| Pp8 | `#` inside closed double quotes is text. An unclosed `"` (inch sign) does not cancel a comment, an apostrophe is not treated as a quote, `\#` works everywhere, lines `# …` in the body of a `DataType: BSL` template (D-045) are not affected | E9; 7 cases in the tokenizer tests; `Concat("AKI ", …, " #", …)` gives `AKI #1` |
| Pp9 | `Median(coll)` (for an even count — the mean of the two middle ones), `Pow(x, y)`, `Exp(x)`, `Ln(x)`; outside the domain — "no value", not NaN/∞. `Union` takes two or more arguments | E10; core tests |
| Pp3 (part) | `MinBy(coll, key)`/`MaxBy(coll, key)` return an element; `$It` as in `OrderBy`; elements without a key are skipped; on a tie — the first; no key at all — "no value". The deciding cause in `Cause` is **not** yet extracted (package D) | E4; core tests and an end-to-end test over individuals |

**Impact on existing applications.** The Pp7 fix changes behaviour in one place of the repository — `agent.bsl`, `Condition: IsDefined($.slotL2)`. The condition was closed and stays closed; the behaviour does not change.

**Not done: a warning about a silent strict miss (F2 of report 08).** The engine has nowhere to emit a warning yet: on a successful write such diagnostics are discarded and do not reach MCP. A simple rule gave 42 false positives on the repository's applications. A narrow rule — a strict read of a non-candidate inside `Filter`/`Map`/`OrderBy`/`MinBy` etc., where a miss breaks the whole collection — never fires in the repository, but **fires 13 times in the AKI model**. F2 is exactly such a case, so the other 12 places in the model should be reviewed by hand before the warning appears. Task — T-434.A1, awaiting decision.

## Package B — window speed and `Cause` cleanup (D-184)

| No. | What changed | Checked by |
| --- | --- | --- |
| Pp2, level 0 | A write to an observation wakes a model subscriber only if the written property is read in the filters of its query. A write of the inference itself (`Count`, `uo6h` …) no longer wakes all the earlier ones | E2; 25 cut-off tests |
| Pp2, level 1 | Query filters that depend only on the candidate and the anchor (`t <= $.t`, `DateDiff($.t, $It.t) < W`, `patient == $.patient`) are checked before recalculation. The subscriber is woken if the candidate passes them before **or** after the write, so leaving the window is also taken into account | Tests: candidate leaving the window, deletion, equivalence of final values with and without cut-off on random scenarios |
| Pp4 (minimum) | Reads of `Condition` and `ValueCondition` are not written into the `Cause` of the computed event: the condition permits the write but does not take part in computing the value. This refines D-068. There is no separate `Guard` field | E5; `Cause` contract test |
| Pp5 (minimum) | Events applied from a `DataType: BSL` package get in `Cause` the triggering value of the BSL property. The link "the case was born from an observation" is now visible in the graph. The author is unchanged (D-159) | BSL controller test |

**What is deliberately not cut off** (always wakes, in favour of correctness):

- a write to the subscriber itself, deletion of an individual;
- link traversals in a filter, nested queries, `$$$`, `$OR` with non-local branches;
- expressions with the current time, `Seq`, `$CurrentActor`;
- a slot that other expressions are also subscribed to;
- **a query whose result is read outside the filter**: `Sum($(…).value)`, `$(…).baseline`.

**Numbers:**

| Measurement | Before | After |
| --- | --- | --- |
| E2: average write, first / last 40 of 160 | 13.7 / 549 ms (×40) | 1.3 / 2.8 ms (×2.2) |
| `perf.cjs`, model v1 | 249 s | 217 s |
| `perf.cjs`, model v2 | 15.1 s | 12.3 s |
| Inferences of `late.cjs` and the repository's applications | — | match |

**Why the gain on the AKI model is modest.** The urine-output windows `uo6h/12h/24h` and `baselinePreAdmission` are written as `Sum($(…).value)`. The engine registers such a query as a dependency on any write to the graph, and pruning does not reach it. Narrowing it to the candidate's properties is T-435. This is the main speed reserve for AKI; the architect's consent is needed: the package B spec classed such queries as not cut off.

**The E2 remainder (×2.2 at a ×2 threshold)** is the model subscriber's own triple pass on every write event. It is removed by a time index (level 2 of Pp2) or package C — T-436.

## What can already be simplified in the AKI model

| Where | Was (workaround) | Can be |
| --- | --- | --- |
| `onsetAt` | Checking the link separately: `IsUndefined($$.onsetIntervention)` | `IsUndefined(@.onsetIntervention.startedAt)` works as intended |
| "relation + value" pairs (`priorMinObservation`, `baselineMin7d`, `weightKg`) | `First(OrderBy(window, $It.value))` | `MinBy(window, $It.value)`; the relations stay — there is no deciding cause in `Cause` yet |
| `stageObservedAt` (F4) | `Union(Union(…), …)` | `Union(a, b, c)` |
| Baseline | Mean instead of median, a caveat in `RuleSource`; MDRD in the adapter | `Median(…)`; MDRD via `Pow` in the model |
| `caseLabel` | `" N"` instead of `" #"` | `" #"` is allowed |
| Case birth package | — | In the `Cause` of the case events — the triggering value of `openCase` |
| `Cause` of `stageScr` | Counters `n48h`/`n7d` from the readiness condition in `Cause` | They are no longer there |

**Not yet possible:** readiness conditions, counters `n48h`/`n7d`, the order of the write rows and `uoFrozen`/`recalcHorizon` — they go away only with package C and T-435/T-436. `tolerance` — with package A′.

## Check on the AKI model (6 November 2026, model side)

Build `528eb2ff` (dist from 07:04 UTC), the replayer, the short `bench/` sets (`bench/README.md`).

- **Probes.** `probe/engine-checks.cjs`: PASS E4, E5, E8, E9, E10, E11, not passed E1, E2, E3, E6, E7 — as in the table above.
- **Same result.** Model v2.1 on the old and new engine: the final state and the value history match on all 21 admissions (`bench/compare.cjs`: `final 0, history 0`).
- **Speed.** −18 / −23 / −84 % (`mimic-s` / `train-s` / `mimic-long`). On the long admission this is more than `perf.cjs` showed: the creatinine windows (`Count`, `First(OrderBy(…, $It.value))`) are cut off by engine B, and they accounted for 89 % of the time.
- **`Cause`.** The reads of the readiness condition (`n48h`, `n7d`, `baseline`, `baselineMin7d`) are gone from `stageScr`. The case properties have in their cause the `openCase` of the observation that gave birth to it. There are 1.6 % fewer `Cause` links (over all three sets).
- **Model simplifications** from the table above are made as model v2.3, except MDRD via `Pow` and `" #"` in the label (document 02, Sec. 9). Inferences are the same, except for the intended replacement of the mean by the median.
- **Remainder.** For the heaviest synthetic patient 79 % of the time is the urine-output windows `uo6h/12h/24h` via `Sum($(…).value)`: 625 738 wake-ups each for 265 urine-output hours, although all hours are frozen. This is an argument for T-435.
- **The 13 strict-miss places** (T-434.A1) were reviewed by hand. Apart from the fixed F2, there are no errors.
- **The freeze of the creatinine windows is removed** (model v2.4). With subscriber pruning it gave only −20 % on the long admission, but cost a limitation on late results. Without it the inferences are the same (`history 0`); the long admission time is 10.0 s against 7.8 s.

## Check of package C, stages 1–2, on the AKI model (6 November 2026, model side)

Branch `claude/t434-pkg-c-topo-042453` (commit `c25b94d5`; after the check merged into `main` on 6 November), model v2.4, the replayer with `BOLDSEA_ROOT` pointing to the branch's working copy. Stages 1–2 of the spec's 7 are done: pioneer tests and recalculation of the cascade in dependency order with cycle diagnostics. There is no write transaction (stages 3–6) yet.

- **Branch tests.** `storage.write-transaction.test.ts`: 44 of 44 pass. The items of stages 4 and 5 (E1 in one package, `a2,b10`, "0 or 1 event per inference", a reference to a temporary inference, `Immutable` by the final result, a template on the intermediate state) are still marked `it.failing`, that is, expectedly not passed.
- **Probes.** `probe/engine-checks.cjs` — the same 5 of 11 not passed. E1 stays FAIL (`b: partial(заменено) → full`, "заменено" = "replaced"): the write in the probe is a "birth + value" package, which is stage 5. The validator, the v2.1 probes and the late-result probe pass.
- **Speed** against engine B: 36.0 / 112.2 / 9.1 s against 42.8 / 138.1 / 10.0 s, that is −16 / −19 / −8 % (`mimic-s` / `train-s` / `mimic-long`). 7.5 % fewer events (59 413 against 64 254). No rejections and no "future".
- **Drafts are gone from a single cascade.** `missing` 934 → 93, 1756 → 397, 154 → 20; deletions 898 → 33, 1435 → 20, 139 → 4. A typical case: hourly urine output no longer has an intermediate `missing: weight` before the weight is computed, creatinine — `assessment: notAssessable` before the baseline is computed. The remaining drafts go through several cascades of one package — stage 5 will remove them.
- **No new values.** A "new values in B" check was added to `bench/compare.cjs`: on all 21 admissions the property history on the new branch is a subset of the previous one (0 keys with new values). Only drafts changed.
- **One change of the final result, and it is a fix.** `AKI M24698912 N3`, `recRepeatScr: 1 → 0`. On the previous engine, on the tick of case resolution, `recRepeatScr` was computed before `resolvedAt` and got "1" for an already resolved case (violation O2). In dependency order `resolvedAt` is set first, the condition `IsUndefined($$.resolvedAt)` is false, the recommendation stays "0". This is a glitch of class D3, which stage 2 removed.
- **The model is not simplified** until stage 5: the model holds no workarounds for intermediate values, and the replayer's package write (observation birth + fields) still produces drafts between rows.

## Check of package C, stages 3–5, on the AKI model (7 November 2026, model side)

Branch `claude/t434-pkg-c-admission-295fd0` (commit `9f6e68c5`, includes stages 1–2; not merged into the main branch), model v2.4.

- **Branch tests.** `storage.write-transaction.test.ts`: 94 of 94, not a single `it.failing` left — items 2.1–2.7 of the spec are done.
- **Probes.** `probe/engine-checks.cjs`: **E1 PASS** (`b: full`, one event). 4 of 11 not passed: E2, E3, E6, E7 — outside package C. The validator, the v2.1 probes and the late-result probe pass.
- **Inferences.** Against stages 1–2: `final 0, history 0, новых значений 0` ("new values 0"), the number of events is the same (59 413). Against engine B — the same as for stages 1–2 (one `recRepeatScr` fix). There were no drafts within one write for AKI already after stage 2: 0 deletions within the same write on all sets; the remaining 57 deletions are revisions by later writes.
- **Time doubled.** 72.2 / 222.3 / 21.7 s against 36.0 / 112.2 / 9.1 s at stages 1–2 (×2.0 / ×2.0 / ×2.4) and against 42.8 / 138.1 / 10.0 s on engine B (×1.7 / ×1.6 / ×2.2). This matches the implementer's measurement (×1.95–2.33).
- **Where the time goes** (profile of P0091, 7.0 → 14.3 s). The admission / preflight phase (`admitSemanticBslFlowV1Plan`) — 58 % of the time, the final computation (`runWriteTransaction`) — 24 %. Of the patient's 428 packages, 138 are transactional, 290 single-row; preflight also runs for single-row ones.

**Conclusion for the architect.** Functionally Pp1 is confirmed on AKI: E1 passes, the inferences did not change, there are no failures. But for this model the second half of the package (stages 3–5) gives nothing beyond stage 2, and costs ×2. Both reserves named by the implementer apply to AKI and would close almost the whole difference:

1. **Do not recalculate at admission if the package gates read no inferences** (spec §7). In AKI the only write gate is `value: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)`; it reads only raw fields of the same row. Admission reduces to the current per-row gates.
2. **Do not preflight a single-row package** — it is atomic by itself. In AKI this is 68 % of packages.

We propose to do at least item 1 before the merge: without it, moving to package C for stream writing (replay, adapters) means doubling the time with zero gain in inferences. There is nothing to simplify in the AKI model for package C: it has no workarounds for intermediate values.

## Check of package C, stages 6–7, on the AKI model (7 November 2026, model side)

The same branch, commit `4ba05852` (stage 6 — `5ea09962`, global transaction queue; stage 7 — regression, the implementer's report `docs/reports/` in `boldsea.loc`). Not merged into the main branch.

- **Transaction tests** of the branch: 110 of 110. Probes: E1 PASS, the same 4 of 11 not passed (E2, E3, E6, E7). The validator, the v2.1 probes and the late-result probe pass.
- **Inferences** against stage 5: `final 0, history 0, новых значений 0` ("new values 0"), the same number of events. No rejections and no "future".
- **Time** 72.4 / 225.9 / 21.4 s against 72.2 / 222.3 / 21.7 s at stage 5 — within noise. As it should be: the replayer writes with a synchronous `commit`; the stage 6 queue does not affect it.
- **Independent confirmation of the implementer's report.** Their AKI numbers (inferences match, E1 PASS, ×1.9–2.4 relative to stages 1–2) matched ours.

**Outcome of package C for AKI.** Pp1 is done functionally: E1 passes, the inferences are the same, there are no failures. The price is ×2 time on stream writing, with no gain in inferences for this model (the drafts were already gone at stage 2). The proposal from the section on stages 3–5 stands: before the merge or right after it, do reserve 1 (do not recalculate at admission if the package gates read no inferences); it is also item 4 of the implementer's for replay. Reserves 2–5 — T-438.

## Check of the package C speed reserves (T-438) on the AKI model (7 November 2026, model side)

Commit `ddfb9411` (package C with T-438 already in the engine's `main`; core build 15:24 UTC, after the last core commit `fd4bf75a`). Model v2.4. Done: admission without recalculation if the gates read no inferences of the package (our reserve 1); a single-row package through an isolated final computation without preflight (our reserve 2); replay without recalculation at admission; node without rehearsal.

- **Inferences** against stage 7: `final 0, history 0, новых значений 0` ("new values 0"), the same number of events on all 21 admissions. No rejections and no "future".
- **Time** 35.9 / 100.3 / 11.1 s against 72.4 / 225.9 / 21.4 s at stage 7 (×0.50 / ×0.44 / ×0.52). Against stages 1–2 (before the transaction) — 0 / −11 / +22 %, against engine B — −16 / −27 / +11 %. The implementer's numbers (35.2 / 101.9 / 10.7 s) are confirmed.
- **Probes.** `probe/engine-checks.cjs`: E1 and **E2 PASS**, not passed E3, E6, E7 — outside package C. E2 is a timing check at a ×2 threshold; the implementer warns that it is sensitive to noise. The validator (0 errors), the v2.1 probes and the late-result probe pass.
- **Branch tests:** `storage.write-transaction`, `transaction-scope`, `apply-modes`, `scoped-wakeups` — 131 of 131. A correction to the section on stages 6–7: the "110 of 110" there is two suites counted twice, together with copies from `dist`. Now only the sources are counted.
- **Where the time goes now** (P0154, 35.5 s). The urine-output windows `uo6h` / `uo12h` / `uo24h` — 53 % (285 thousand calls each), the case's `onsetObservation` — 15 %. The write transaction is no longer visible in the profile as a separate item.

**Outcome.** Package C now costs nothing on AKI: inferences as at stage 7, time at the level of stages 1–2. The main AKI speed reserve is again T-435 (narrowing `$(…).prop` for the urine-output `Sum` windows); the next one is `onsetObservation` only for an open case (a model fix).

**Model v2.5 on the same engine (7 November 2026).** The case onset is split by series (document 02, Sec. 9): −8 / −14 / −8 %, `history 0`. On P0154 more than half of the time is now the urine-output windows, that is, T-435.

## Check of T-435 on the AKI model (7 November 2026, model side)

Branch `claude/t434-pkg-b-window-subscriptions-bfa8d6`, commit `4a6af705` (from `main` `ddfb9411`, not merged), build 18:42 UTC after source fixes. Model v2.5.

- **Inferences** against `v2.5` on `main`: `final 0, history 0, новых значений 0` ("new values 0"), the same number of events on all 21 admissions. No rejections and no "future".
- **Time** 20.6 / 48.9 / 5.5 s against 33.0 / 86.7 / 10.2 s (×0.63 / ×0.56 / ×0.54); P0154 31.9 → 16.8 s. Matches the implementer's report (×0.62 / ×0.55 / ×0.54).
- **Probes.** E1, E4, E5, E8–E11 PASS; E3, E6, E7 not passed, outside the task. E2 FAIL in one run of three, PASS in two (×1.9 at a ×2 threshold): it is a timing check and varies with noise. The validator (0 errors), the v2.1 probes and the late-result probe pass.
- **Branch tests:** `write-transaction`, `transaction-scope`, `apply-modes`, `scoped-wakeups`, `slot-extractor` — 173 of 173.
- **Where the time goes now** (P0154, 16.2 s). Model properties — 4.3 s (27 %): the urine-output windows 2.9 s with 857–930 calls per window instead of 285 thousand. The rest is the engine itself: the admission environment with copying of subscriptions (`_createAdmissionEnvironment` / `forkSubscriptionsFromChain`) — 29 % / 24 %, checking candidate filters when cutting off wake-ups (`filterScopedWakeUps`) — 25 % (the profile shares overlap).

**Outcome.** T-435 closes the main AKI reserve without changing the inferences. The AKI time on the short sets since the start of the packages (v2.1 on engine 1.1: 52.2 / 186.9 / 62.2 s) fell 2.5 / 3.8 / 11 times. The model is no longer the main cost item. Further reserves are in the engine: copying subscriptions into the admission environment (item 3 of T-438, postponed at a share of ≈9 %, now ≈24 %) and the cost of the candidate check during pruning. We propose that the architect revisit the decision on item 3 of T-438.

## Open questions to the architect

From 06, unchanged:

1. Pp1 — gates per row, only the package result into the graph?
2. A new event field for reads, or is what was done in A/B enough?
3. Pp5.1 — keep D-159?
4. Pp10 — decimal arithmetic or tolerance?

New, following A and B:

5. ~~T-435 — narrow the `$(…).prop` dependency~~ — done 7 November (`508dcf2c`).
6. T-434.A1 — a warning channel and a narrow rule about a strict miss.
