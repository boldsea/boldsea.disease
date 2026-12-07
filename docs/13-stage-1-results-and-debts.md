# Stage 1 results and debts

*Translated from the Russian original, which is not published in this repository.*

*What the first stage confirmed, what remained open, and what of the findings is deferred — for ourselves, not for presentation*

Revision 1 · 19 November 2026 · to [12-stage-1-claims.md](12-stage-1-claims.md) (claims and check results), [10-engine-changes-results.md](10-engine-changes-results.md), [bench/README.md](../bench/README.md) · the debt list (Sec. 3–7) is replaced by Sec. 5 of [16-stage-2-results.md](16-stage-2-results.md); the decision on the Z4 gap (Sec. 2) is there too, Sec. 4

---

## 1. Stage result

The first stage checked the mechanism: the AKI course model executes over a stream of records, and its inferences have the properties claimed in the concept. Clinical accuracy and the demonstration were not part of the stage.

**Confirmed** (document 12, Sec. 5; model v2.5, engine `7ebc63a9`):

- execution in availability-time order with no look-ahead (Z1);
- revision by a late result through new events (Z2);
- a transition as an event with grounds (Z3);
- "unknown" ≠ "negative" (Z5);
- history dependence: 788 of 821 differences on 48 counterfactual pairs trace back to the changed record (Z6);
- separation of the two timescales (Z7);
- assignment to episodes, including repeat episodes (Z8);
- agreement with an independent reference implementation: maximum stage 200 of 200, discrepancies only in the definition of episode end (Z9);
- execution within working time: train, 200 patients — 126 s (Z10).

**Partially confirmed — traceability (Z4).** Two classes of inferences have no grounds in `Cause`:

1. case birth: the condition "stage ≥ 1" sits in `Condition`, and condition reads are not written into `Cause` (Pp4, D-184) — 104 of 104 cases;
2. inferences from absence: `notAssessable`, `missing`, `basis = inferred`, `episodeStatus = open` — empty `Cause`.

The nature is the same: grounds checked in a condition or over an empty window do not get into `Cause`.

**What the stage did not check** — document 12, Sec. 3: plurality of models and competing explanations (second stage), binding to the model revision (accepted from the engine design), everything clinical and demonstrational.

## 2. Decision on the Z4 gap

Options:

- **model:** guidance on the structure of `Condition` — read the condition in the value expression, or introduce extra properties needed only so that the grounds get into `Cause`;
- **engine:** change the algorithm that forms `Cause` — a separate field for condition reads (package D, question 2 to the architect in 06 and 10), grounds for an inference over an empty collection.

**Decision (19 November):** do not choose now. In the second stage the defect does not hinder implementation, and the failure cases need to be accumulated on another model, so that the decision does not rest on a single case.

**What to do for this in the second stage:**

- run `eval/structure.cjs --profile eval/profiles/<model>.cjs` on every set (the journal is printed at the end; with `--json`, in the `journal` field);
- keep a journal of traceability failures broken down into three classes: grounds in `Condition`; inference over an empty window or empty collection; grounds changed while the value stayed the same (item 4.2 below);
- for each failure, record which workaround is possible in the model and what it costs (extra properties, readability);
- return to the choice when the classes and their frequency are visible on two models.

## 3. Debts: do before the second stage starts

Trivial, no architect decisions needed. **All four done on 19 November.**

| No. | What | Done |
| --- | --- | --- |
| D1 | Finding `boldsea.loc` from any working copy: previously `../boldsea.loc` from the project root; from `.claude/worktrees/` it was not found without `BOLDSEA_ROOT` | `replayer/boldsea-root.cjs`: `BOLDSEA_ROOT`, otherwise `boldsea.loc` next to the project or next to one of its ancestors. Used by the replayer, the validator, the `probe/` probes (they had an absolute path). The validator and the D3 measurement were run from a working copy without the variable |
| D2 | Baseline states for regression in git (exports are outside git) | `bench/fingerprint.cjs make/check`: hashes of `final` and `history` by patient and property with the `compare.cjs` keys (shared module `bench/state.cjs`) and the number of model events. `run.cjs` writes `bench/out/<label>/fingerprint.json`; `--base` without local exports compares against the fingerprint. Fingerprints: `bench/out/v2.5`, `v2.5-eng435`, `v2.5-eng7ebc`; `eval/fingerprints/v2.5-7ebc63a9.json` — train, train-oracle, cf-base, cf-var of document 12 |
| D3 | Regression on history on the current engine (D-186…D-189 came in after 7 November) | `v2.5-eng7ebc` (`7ebc63a9`) against `v2.5-eng435` (`508dcf2c`): `final 0, history 0` on all three sets, the same number of model events, the same time (20.3 / 49.2 / 5.5 s). Total events are 0.4 % more, all of them engine system definitions (`ReadPermission` etc.), not the model |
| D4 | `eval/` as a shared tool | The AKI model vocabulary moved into the profile `eval/profiles/aki.cjs`. It holds: case, transition and its times, birth, "value — grounds relation" pairs, decisive inferences, clock-dependent properties. Checks by AKI definitions (stage content, Z8) are the profile's `checkCase` / `checkPatient`. `structure.cjs`, `counterfactual.cjs` and `timescales.cjs` take the vocabulary from `--profile`. Their output on the baseline runs matched the previous one (two wordings changed in `structure`). `unknown.cjs` and `reference.cjs` remain AKI checks. `structure.cjs` now prints at the end the journal of Z4 failures by the three classes from Sec. 2 (on train: 104 / 2859 / 71). Pairs where stale grounds are expected from the model design (`recRepeatScr ← lastScrAt`, 84) are shown separately (the profile's `expectedStale` field) |

## 4. Debts: the AKI model

They do not hinder the second stage; they are done if AKI stays in the work (for example, as one of two models over shared observations).

| No. | What | Found | Decision |
| --- | --- | --- | --- |
| M1 | `Immutable` on `caseBaselineObservation`, `caseBaseline`, `lowerLimit` blocks revision by a late result: for 4 train cases the onset grounds are not the first positive observation; P0404 has a different `caseBaseline` and `resolvedAt` 23.5 h later | Z2, Z7 | Remove `Immutable`, check `history` on `bench/` and `out/eval/` |
| M2 | After T-435, `uoFrozen` / `recalcHorizon` are needed not for speed but as a horizon: `recMeasureWeight` (F5) infers "no weight" only from frozen hours | Document 12, Sec. 4 | Replace the horizon with an explicit parameter, then remove the freeze; `history 0` except where intended |
| M3 | `MinBy` by value with equal values picks by recording order: the oracle and the normal run pick different observations with the same value (2 train observations) | Z7 | A key that breaks ties by `observedAt` |
| M4 | `RuleSource` on 1 of 57 inferences | Validator | Only if presentation is needed (section 7) |
| M5 | The definition of episode end differs from the reference implementation (`resolutionFactor` against stage 1 criteria; behaviour during ongoing RRT) | Z9 | A clinical question, not a mechanism debt |

## 5. Debts: the engine

`boldsea.loc` tasks. None blocks the second stage.

| No. | What | Status in the engine | What for |
| --- | --- | --- | --- |
| Ye1 | Grounds of a condition and of an empty collection in `Cause` | Package D, question 2 to the architect | The Z4 gap — decision deferred (Sec. 2) |
| Ye2 | `Cause` with an unchanged value: the grounds changed, the value is the same — there is no new event, `Cause` points to the old grounds (`recReviewNephrotoxics ← stage` — 38, `recRRTEvaluation ← stage` — 30, on MIMIC `weightKg ← weightObservation` — 4) | Not filed | The third class of the failure journal (Sec. 2); decide together with Ye1 |
| Ye3 | Deciding cause in `Cause` (E3) | Package D | Convenience; explicit grounds relations in the model work (Z4) |
| Ye4 | Actor of the case header (E6 / D-159). The path without a new decision is a listener agent with an explicit `: actor:` (T-381) | Question 3 to the architect | Demonstration |
| Ye5 | Warning about a silent strict miss (T-434.A1) | Awaiting decision | Important for models written by an LLM — second stage |
| Ye6 | Decimal arithmetic (Pp10) | Awaiting decision; the model has a `tolerance` | The tolerance is enough |
| Ye7 | `Let` (E7), `DateTime` as text | `Let` done (T-434.E, `b36a4751`, 19 November); used in the sepsis model (document 14, R3). `DateTime` as text — package E | Convenience |
| Ye8 | Distinguishing two revisions of one model inside the graph: in the export `model` is the name, the revision is the run's `modelSha` | Not checked | A short probe when needed |

## 6. Speed and efficiency

Speed is no longer a condition of the work (Z10). Reserves, from the P0154 profile data (document 10):

| No. | What | Share / status |
| --- | --- | --- |
| Ss1 | Copying subscriptions into the admission environment (`_createAdmissionEnvironment`, `forkSubscriptionsFromChain`) — item 3 of T-438, deferred | ≈ 24–29 % |
| Ss2 | Checking candidate filters when pruning wake-ups (`filterScopedWakeUps`) | ≈ 25 % |
| Ss3 | E2 at the ×2 threshold — triple subscriber pass (T-436) | Sensitive to noise |
| Ss4 | Replay after package C (T-439), transaction scope (T-437) | Not AKI-specific |
| Ss5 | Control figures: full run of MIMIC demo v2 and a 14-day admission on the current engine (the last ones — 862 / 2620 s on v2) | **Done 19 November** (document 14, R1): 257 admissions — 288 s in 8 processes against 86 min; maximum per admission — 95 s against 2620 s |

## 7. Analysis and demonstration

Deferred to the second-stage case: it is done there, on the new model.

| No. | What |
| --- | --- |
| Aa1 | Extracting the "inference → records → rule" chain from the export (post-analysis by `Cause` and grounds relations) |
| Aa2 | Visualization of `Cause` in the SPA (T8); the stand: the model on the stand is v2.1, update it together with the engine node; inventory of the stand applications after D-186 (T-447) |
| Aa3 | Protocol for building a model with an LLM + expert, filling `RuleSource`, readability criterion (G6) |
| Aa4 | Clinical metrics: kappa for stages (G2), onset estimate against the generator's ground truth (G7), MIMIC discrepancy classes, clinician sign-off on the step 1 answers (documents 07, 11) |
| Aa5 | Comparison with a baseline implementation (SQL/CQL/Python + provenance) — mandatory for the second stage, see the plan |

## 8. Documents

| Document | Status |
| --- | --- |
| 01 Concept | In force |
| 02 Implementation in BSL | In force, describes model v2.6 (v2.5 + birth grounds in `SetValue`, document 16, M6) |
| 03 PoC plan and resources | Stage 1 archive: steps 2–6, gates, expert resources replaced by documents 12 and 13 |
| 04 Step 0 check | Archive |
| 05, 06, 10 Engine | In force as a journal of proposals and results |
| 07 Expert brief | Stage 1 archive |
| 08, 09 Stand check | Archive |
| 11 Expert review | Input for choosing the second-stage case |
| 12 Stage 1 claims | Final: claims, criteria, results |
| 13 Results and debts | This document |
| 14 Stage 2 plan | [In force](14-stage-2-plan.md): sepsis alongside AKI, claims K1–K9 |
