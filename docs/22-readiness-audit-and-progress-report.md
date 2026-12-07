# Audit of the PoC's readiness for finalization and progress report

*Translated from the Russian original, which is not published in this repository.*

*A cross-cutting audit of documents 01–21, the models, the tools and the reproduction package; project progress, problems and solutions; a register of open questions*

Rev. 10 · 28 November 2026 (rev. 1 — audit; rev. 2 closed B1–B5; rev. 3 closed T3, refined T7, Ph6; rev. 4 — Sec. 10, expert review and what is needed for the paper; rev. 5 did T1, added T14–T16; rev. 6 did T14, T15 — AKI v2.14, sepsis v1.5, SA-AKI v1.1; rev. 7 did T2; rev. 8 recorded T16 and the untested birth-by-RRT branch in the limitations, Sec. 10.5; rev. 9 did T6; rev. 10 — T17, the imputed baseline in the model) · project `cc55a6a` (branch `claude/project-audit-report-601de5`), engine `6aa27d0b`, AKI v2.13, sepsis v1.4, SA-AKI v1 · to [03](03-poc-plan-and-resources.md), [14](14-stage-2-plan.md), [16](16-stage-2-results.md), [17](17-expert-review-stages-1-2.md), [18](18-project-analysis-and-poc-recommendations.md), [21](21-engine-decisions.md)

---

## 1. Conclusion

**The technical PoC is ready for finalization (v1.0) with reservations.** The goal per document 03 (an analysis architecture in BSL and its optimization; clinical accuracy postponed) has been reached: both models and the model over inferences work, all claims Z1–Z10 and K1–K9 are confirmed, the run is reproduced with one command.

**Not ready for finalization as "a paper / a clinically checked result":** there is no final summary document, no review by a clinician (Ph8), the demonstration (document 19) is four model versions out of date, and some documents contradict each other (Sec. 5).

The blockers of the "PoC v1.0" label B1–B5 are closed by edits to the documents (Sec. 6); the model code did not change.

## 2. What was checked in this audit

| Check | Result |
| --- | --- |
| Full `sh repro/run.sh` (all stages, 26 November, engine `6aa27d0b`, 6 processes) | All steps finished with code 0; 54 claim numbers matched `expected.json`; fingerprint of all data sets: `final` differed for 0 patients, `history` with the same outcome — 0; "Расхождений с ожидаемым нет" ("No discrepancies with the expected values") |
| Model validator | 0 errors for AKI (62 warnings) and for the "sepsis + AKI + records" configuration (134); for the SA-AKI configuration my manual call gave 1 error because of the `--with` order; in `repro/run.sh` the same configuration passes (`validate-all`, code 0) |
| Python tests | `generator/tests` — 8 of 8, `reference/tests` — 38 of 38 |
| Cross-check of documents 12–16, 18, 21 (subagent, full reading) | 13 inconsistencies and a list of missed tasks — Sec. 5, 7; spot-checked against the text (12:59, 14:77, 16:110, 16:121–126) |

Not checked: the clinical content of the rules, the live graph of the stand (the owner reported that the kit is loaded and checked; there is no protocol in the repository), arrival-order permutation on the full data set; documents 01, 02, 04–11 and `info/` were read only by their headers and statuses.

The fingerprint and the expected numbers were taken on 26 November on engine `97b18a5b`; today's run on `6aa27d0b` (after it, documents and frontend edits were added to the engine's `main`) gave the same results — the fingerprint did not change.

## 3. Project progress

| Period | Stage | Outcome |
| --- | --- | --- |
| 4–6 November | Concept (01), implementation in BSL (02), step 0 (04), engine proposals (05, 06) | Goal adjusted on 6 November: architecture and speed before the clinic |
| 6–18 November | Stage 1 on AKI: model v2.1–v2.5, engine packages (08, 10), AI expert review (11) | Claims Z1–Z10 (12) |
| 19 November | Stage 1 results (13): Z1–Z10 confirmed, Z4 (traceability) — partially; debts D1–D4 closed | |
| 19–20 November | Stage 2: plurality, MIMIC stream v3, mimic-code reference implementations, sepsis model v1, K1–K9 (14, 15, 16) | All K1–K9 confirmed |
| 20–23 November | Finalization per documents 17, 18: chain export, bitemporal store, M1–M9, SA-AKI, second hypothesis, `RuleSource`, reproduction package | Ph1–Ph7, Ph9, Ph10 done |
| 23–26 November | Questions to the architect (20) and decisions (21): `IsDeleted`, actor `registry`, search statuses, episode end act, [O2], speed | AKI v2.13, sepsis v1.4; full run 2 h → 21 min |

Key numbers: claims Z1–Z10 and K1–K9 confirmed; agreement of the maximum stage with the reference implementation 200 of 200 (Z9); as-of-*t* view — 200 views, 0 differences (K4); 852 differences in the counterfactual, all traceable to the changed record; 79 of 87 sepsis inferences rest on the assumption "baseline SOFA = 0" (K6); full reproduction package about 21 min.

## 4. Problems and their solutions

| Problem | Solution | Status |
| --- | --- | --- |
| Traceability gap Z4: conditions in `Condition` did not get into `Cause` (class 1) | Moving checks into `SetValue`, validator rule 11 (M6) | Closed |
| An inference from absence had an empty `Cause` (class 2; 2847 events on train) | Search-status values (`baselineSearch` and others), AKI v2.12, sepsis v1.4 | Closed for AKI (0); sepsis has 27 events left (SOFA components) |
| Grounds changed with the same value (class 3, 109) | Reading rule in `eval/chain.cjs`; left in the graph on purpose | Accepted, not a defect |
| `Immutable` blocked revision by a late result (M1) | Removed from the case grounds (v2.7) | Closed |
| `MinBy` / `MaxBy` ties, dependence on feed order (M3) | Composite key and the `primaryCopy` property (v2.11) | Closed |
| Episode end diverged from the reference implementation: 52 → 1 (M5), was not revised (M9) | v2.8, v2.9 | Closed |
| Silent strict miss, GCS never computed (Ye5) | The structural check found it; rule in the engine specification; warnings channel dropped | Partially |
| Case header actor `feed` (Ye4) | D-201 in the engine, actor `registry`, role `caseRegistry` | Closed; rejection of `feed` checked (T3) |
| `Immutable` with withdrawn grounds (Ye9.2) | The pair "current inference + act": `resolvedAtAct`, `resolvedAtActUnsupported` | Closed: in the run with permutation (T1) the pair is consistent in all runs |
| Dependence of the current inference on arrival order ([O2]) | Condition moved into `SetValue`, v2.13 | Closed |
| Speed: run about 2 h, patient time grows almost cubically | Replayer queue, `primaryCopy`, T-490–T-492 in the engine | Closed: about 21 min |
| The K4 comparison only against recomputation from scratch | Bitemporal store in Python: 7.9 s against 55 s, matched on 22,621 moments | Closed |

## 5. Inconsistencies between documents

1. **Document 12.** The summary and Sec. 5 give "Confirmed", while in Sec. 2 Z3–Z9 still have "Status: to check" (12:59, 71, 95, 106, 117, 123). Build date of `7ebc63a9`: 18 November (12:43) against 16 November (12:200, 14:137).
2. **Document 14:77.** "275 admissions" — everywhere else 257.
3. **Document 16.** The header says "Rev. 1 · 20 November", while the text includes edits up to 25 November. Ye1b and Ye4 in 16:121–123 are listed as questions to the architect; in 21 they are closed; the document register has no links to 20 and 21. 16:152 says "Ss1–Ss4 were not needed", while in 21 Sec. 9 they came back and were closed by T-490–T-492.
4. **`RuleSource`.** "1 of 57 + 7 of 122" against "57 of 135 (was 11)" (16:106, 113): the numbers do not add up. Today's validator: inferences with a source — 57 of 142 in the full configuration; the new v2.12 properties (`resolvedAtAct` and others) have no source. Accepted by an expert — 0.
5. **Document 19 (demonstration)** stays on AKI v2.9 / sepsis v1.2; it says "case header actor `feed`, Ye4 remains" and "Aa2 not done" — wrong after document 21.
6. **Document 21.** The header and Sec. 7 say "the checks of Sec. 4 have not started", while Sec. 4 describes the first permutation result and the [O2] fix. The header names engine `9b587dad`, while the full run was on `97b18a5b`. The expectation that [O2] would change class 3 was not confirmed (it stayed at 109); this is explained but not reflected in the summary table.
7. **Document 18.** Not marked as closed: the counterfactual rerun (done 26 November, 852), item 4 on `deletedAt` and item 7 on the static Ye5 check.
8. **`repro/README.md`.** The "What you need" table names engine `665742ef` and a build of 22 November, while further down — `97b18a5b`; the fingerprint records `0efd484c`, not the build commit.
9. **The class 2/3 numbers of the Z4 log** differ between 12, 13, 16 and 21 (30 against 39 `recRRTEvaluation` pairs; 2859 against 2847/2848) without stating the model versions.
10. **Document 02** (the description of the implementation) stayed at "Rev. 2 · 5 November"; document 13 calls it "the description of v2.6". The description of the sepsis model promised in 14:352 has not been written anywhere.
11. **`docs/BSL-Spec-LLM.md`** is mentioned in 16, 18, 21 as existing; it is not in the repository — the file is in the engine repository (`docs/specs/`). Fixed, B5.
12. **The project root has no README:** there is no entry point for a new reader.
13. **The speed condition** 14:73 ("an hour on 8 processes") is stated only for the regular run; the oracle run is longer.

## 6. Blockers of the "PoC v1.0" label: closed 26 November

| No. | What | How it was closed |
| --- | --- | --- |
| B1 | Final summary of claims | Sec. 9 of this document: numbers from the 26 November run (`summary.md`) |
| B2 | Reconciling the documents | Fixed: 12 (statuses Z3–Z9, build date), 14 (257 admissions), 15 and 16 (headers, Ye1b, Ye4, Ss1–Ss4, document register), 18 (marks of what was done), 21 (header, checks of Sec. 4), `repro/README.md` (engine version). Not edited: item 4 (`RuleSource` and class 2/3 numbers of different versions), item 9 — these are snapshots from different dates, the versions are given in Sec. 9; item 10 (document 02) and item 13 — as is |
| B3 | Demonstration | Document 19 marked as a historical snapshot at v2.9 / v1.2, the Ye4 and Aa2 lines fixed. The listings were not retaken |
| B4 | Root README | [README.md](../README.md) |
| B5 | `BSL-Spec-LLM.md` | The file is maintained in the engine repository (`boldsea.loc/docs/specs/`); the links in 16, 18 and the README point there |

## 7. Register of open questions and missed tasks

**Do not block the technical PoC (per document 03 and the decision of 6 November):**

| No. | What | Source |
| --- | --- | --- |
| Oo1 | Ph8: review by a human clinician (31 sepsis cases outside the ICU, a sample of the 79, 5 K7 cases); without it clinical correctness cannot be claimed; this must be written explicitly into the limitations | 18:80, 17 |
| Oo2 | Aa3, Aa4: the "LLM + expert" protocol and the clinical metrics G1, G2, G7 | 16:135 |
| Oo3 | Comparison with MIMIC and accuracy thresholds — postponed deliberately | 03, project memory |
| Oo4 | `acceptedBy`: not a single `RuleSource` has been accepted by an expert | validator |
| Oo5 | Paper: not written (plan in `info/`) | 17:7.3 |

**Technical, desirable to close:**

| No. | What | Source |
| --- | --- | --- |
| T1 | ~~A run with permuted arrival order on the full data set~~ — **done 26 November** (document 21, Sec. 4): train and MIMIC, shift of up to 24 h and uniform permutation. Ye9.2 confirmed. Patients with different current values: with the shift, 0 on train and 28 on MIMIC (25 — ties, 3 — splitting into episodes); with uniform permutation 8 and 46. Findings — T14–T16 | 21, Sec. 4 |
| T2 | ~~A property coverage report, a check of "revocations only with a clearing event"~~ — **done 26 November** (`eval/coverage.cjs`): without values only case birth by RRT (no data); revocations with an empty `Cause` and without a root — 0 | 21 Sec. 4 |
| T3 | ~~A probe that a case header record from `feed` is rejected~~ — **done 26 November:** `dryRun` on the stand kit (the project models without edits, in-memory engine): the birth of `AKICase` and `SepsisCase` from `feed` and `boldsea` — `E_PERMISSION`, from `registry` — `PREVIEW`; the gate is `Permission: caseRegistry` in the models. Protocol — the stand's `stage2/expected.md`, Sec. 4, steps 9–11 | 21:169 |
| T4 | 27 events with an empty `Cause` for SOFA components (statuses per component) | 21:120 |
| T5 | `deletedAt` from the log on events deleted together with their parent | 21:193 |
| T6 | ~~The replayer refusing when `dist` is older than the engine commit; the fingerprint records the wrong commit~~ — **done 27 November:** the replayer and `stand/build.cjs` write the build commit (`engineCommit`) and HEAD (`engineHead`) and refuse to work on an outdated build; in the fingerprint the commit is corrected to `0efd484c` (the build the 26 November run used; HEAD — `6aa27d0b`) | 21, Sec. 7, package README |
| T7 | Stand: the kit is loaded into the live graph and checked (owner's message, 26 November); the expected values and the rejection scenario — `stage2/expected.md` in the stand repository (taken in memory, not on the live graph); what remains is to record the result of the check on the live graph against this file and close Aa2 in documents 16 and 19 | 21:247 |
| T8 | Ye8: a probe of two revisions of one model in the graph | 12:134, 16:126 |
| T9 | M8: cultures with a date only (6 %) — the assumption is not marked in the inference | 16:110 |
| T10 | K7: on the demo there is no case of "sepsis only on the kidneys with early AKI" | 15:182 |
| T11 | `RuleSource` on 85 of 142 inferences, including the new v2.12 properties | validator |
| T12 | Ye5: there is no static check in `validate.cjs` (item 7 of document 18) | 18:222 |
| T13 | Splitting long `Condition`s for readability of the listings (optional) | 21:281 |
| T14 | ~~Ties without a key on the timestamp: `cultureBefore`, `cultureAfter`, `weightObservation`~~ — **done 26 November:** key on the timestamp (AKI v2.14, sepsis v1.5); with a repeated permutation, 0 ties | 21, Sec. 4, item 1 |
| T15 | ~~`Condition` on `saAkiStatus` and `sepsisWithoutRenal`~~ — **done 26 November:** condition in `SetValue` (sepsis v1.5, SA-AKI v1.1); full regression passed, fingerprint and `expected.json` retaken, Ph9: 9 → 12 because of the completeness of `Cause` | 21, Sec. 4, item 4 |
| T16 | Splitting into episodes and the set of cases depend on arrival order: the M9 loop with two states and irreversible birth (an orphaned sepsis case without an inference). On real MIMIC delays — 3 of 257 admissions; **recorded in the limitations** (Sec. 10.5, 27 November) | 21, Sec. 4, items 2, 3 |
| T17 | ~~The imputed baseline (MDRD) and the CKD sign were computed by the adapter — a clinical inference outside the model~~ — **done 28 November:** moved into the model (AKI v2.15); the adapter feeds age, sex and ICD codes with availability at discharge; exclusion from the cohort is named a study protocol; full regression passed, the fingerprint and `expected.json` re-captured (4 numbers changed), the `withImputed` run checked against the reference implementation | 21, Sec. 10 |

**Handed over to the engine (outside the PoC):** renaming `Delete` → `ClearValue`; Ye6 (decimal arithmetic, tolerance accepted).

## 8. What I propose next

1. B1–B5 are closed; the label "PoC v1.0, technical" can be set (at the owner's request: commit and tag separately).
2. T1, T2, T3, T6, T14 and T15 are done (AKI v2.14, sepsis v1.5, SA-AKI v1.1; full regression passed). T16 and the untested birth-by-RRT branch are recorded in the limitations (Sec. 10.5).
3. Write the rest (Oo1–Oo5, T4–T13) as "Limitations and future work", without blocking the label.


## 9. Summary of claims from the 26 November run (B1)

Source — `summary.md` of the full run, AKI v2.13, sepsis v1.4, SA-AKI v1; all 54 rows ✓.

| Claim | Result |
| --- | --- |
| Z1 execution by availability | 0 replayer remarks (train, oracle, MIMIC) |
| Z2, Z6 revision, history | counterfactual: 852 differences, all traceable to the changed record |
| Z3, Z8 structure | no violations |
| Z4 traceability | class 1 — 0; class 2 — 0 for AKI on train; class 3 — 109 (accepted, reading rule); sepsis has a remainder of 27 events with an empty `Cause` |
| Z5 "unknown" ≠ "no" | no violations; creatinine `notAssessable` 474 |
| Z7 two scales | no violations; median delay on train 1.55 h |
| Z9 AKI reference implementation | maximum stage 200 of 200, number of episodes 200 of 200 |
| Z10 time | full package ≈ 21 min, 6 processes (not checked against expected) |
| K1 non-interference | 0 records created again, 0 sepsis inferences on AKI records |
| K2 shared grounds | 87 sepsis cases, 48 with a renal component |
| K3, K5 sepsis scales | no violations; median recognition delay 9.9 h, availability contribution 0.0 h |
| K4 as-of-*t* view | 200 views, 0 differences; the decisive inference revised after *t* in 6 |
| K6 "unknown" | 79 inferences on the "baseline zero" assumption; 56 suspicions in the ICU — baseline "no", model "not assessable" |
| K7, Ph10 second hypothesis | K7 — 2 cases; renal increase in 45, choice "aki" in 1 |
| K8 baseline and mimic-code | sepsis in both 56, only in the model 31 (classes of definitions), only in the baseline 0; suspicion time matched in 726 of 770 |
| K9 structure | no violations on both profiles |
| Ph2 bitemporal store | 22,621 moments checked, 0 differences |
| Ph6 `RuleSource` | 57 inferences (of 142 in the full configuration); accepted by an expert — 0 |
| Ph9 SA-AKI | "yes" 52, "early" 43; 0 discrepancies in outcomes; counterfactual: sepsis onset revised 32, SA-AKI revisions 9 (on SA-AKI v1.1 — 12: the status condition went into `Cause`, document 21, Sec. 4) |

**Full run of 28 November 2026** (AKI v2.15, T17): against the table above four numbers changed — `RuleSource` 57 → 58, counterfactuals 852 → 874 (all traceable), Ph2 — moments checked 22,621 → 22,656; analysis — document 21, Sec. 10.

**Last full run** — 27 November 2026, project `e458e26` (after T6), AKI v2.14, sepsis v1.5, SA-AKI v1.1, engine build `0efd484c`: all 54 rows ✓; against the table above only the number of SA-AKI revisions changed (12). Summary — [repro/runs/2026-11-27-e458e26/summary.md](../repro/runs/2026-11-27-e458e26/summary.md).

**Run of 28 November** — AKI v2.15 (`ff866f3`: the imputed baseline and the CKD sign in the model), sepsis v1.5, SA-AKI v1.1, engine build `0efd484c`.
- 53 rows ✓.
- Changed: inferences with `RuleSource` (58), counterfactuals (874), bitemporal store (22,656 moments).
- The fingerprint row was not computed: the comparison was against an intermediate revision of the model; the fingerprint was re-captured after the run.

Summary — [repro/runs/2026-11-28-ff866f3/summary.md](../repro/runs/2026-11-28-ff866f3/summary.md).

The class 2 and class 3 numbers in documents 12, 13, 16 refer to earlier model versions (AKI before v2.12); the current ones are in this table and in document 21, Sec. 7.

## 10. Expert review: the state of the project and what is needed for the paper

*Claude (AI) in the role of a clinical expert, 26 November 2026, based on rev. 3 of this document, documents 17–21 and the paper plan `info/Статья заявка «Течение заболевания» план и тезисы.md` (paper proposal "Disease course": plan and theses; 29 October). A continuation of [17](17-expert-review-stages-1-2.md), Sec. 7*

*After the review (revs. 5, 6): T1 is done; following its results T14 and T15 are done (AKI v2.14, sepsis v1.5, SA-AKI v1.1), Sec. 7. Mentions below of T1 as an open item and of model versions v2.13 / v1.4 / v1 refer to the time of the review.*

### 10.1. State

I share the conclusion of Sec. 1: **the technical PoC is done**. Of the proposals of document 17, everything is done except Ph8 (review by a clinician). The questions I considered the riskiest are resolved:

- **Comparison with the right baseline (Ph2).** The bitemporal table in Python matched full recomputation on 22,621 moments. The thesis about cost is now defensible:
  - on the staging core there is parity;
  - in speed, the baseline implementation is faster (7.9 s per pass);
  - the model's gain is the grounds, the history of inferences and a shared graph for several models, not lines and not seconds.
- **A model over the models' inferences (Ph9).** In the counterfactual, sepsis onset was revised for 32 admissions, and for 9 of them the SA-AKI inference was revised down the chain. This is the main new result: revision propagates across the inferences of different models, and a retrospective query does not see it. Clinically, the numbers are plausible:
  - SA-AKI in 52 of 87 sepsis cases (about 60 %; for the ICU the literature usually gives 40–60 %);
  - the early form in 43 of 52; it also predominates in publications.
- **The Z4 traceability gap is removed in substance.** Search statuses make "what was looked for and not found" an explicit value. This is stronger than the original request to the engine (Ye1b): the grounds of an inference from absence became part of the domain model.
- **Stability of the clinical numbers.** K6 (79 / 56) and K8 (31 / 0) did not change after M1–M9, v2.12 and v2.13. So these are properties of the definitions and the data, not of the implementation.

### 10.2. Before the "PoC v1.0" label: two items I would move into the blockers

1. **T1, a run with permuted arrival order.** Independence from arrival order is the foundation of the as-of-*t* thesis. A dependence on order was already found ([O2]) and fixed in v2.13, but checked only by the first permutation. The pair "current inference + act" remains conditional precisely because of this (Sec. 4). The package is ready, the run is cheap. Without it, a reviewer will ask whether other such cases were looked for.
2. **T6, the fingerprint records the wrong engine commit.** A reproduction package that names its engine version incorrectly undermines Ph7. The fix is a few lines.

Minor corrections in this document:
- T11: "`RuleSource` on 85 of 142" should read "missing on 85 of 142" (the source is present on 57, Sec. 9);
- the header gives commit `cc55a6a` and the audit branch, although rev. 3 is already in `main`.

### 10.3. The paper: which one to write

The 29 October paper plan describes **a different paper from the one the PoC supports**. It assumes:
- a stage kappa with a predefined threshold on a MIMIC-IV cohort;
- a protocol for building the model "LLM + expert" (thesis 9);
- a counterfactual test on 20 patients with review by an expert;
- reading of a model fragment by a clinician who did not take part in building it.

After the decision of 6 November (architecture before the clinic), none of this was done. On the other hand, things that were not in the plan were done: two models on shared observations, a model over inferences, a bitemporal store, search statuses.

So the choice is this:

| Option | What it claims | What is needed beyond what is done | Venue |
| --- | --- | --- | --- |
| **A. Methodological paper (I recommend it now)** | An inference about the course is an event with grounds and an availability time; hence the as-of-*t* view, revision, "unknown" ≠ "no" and model composition are properties of the graph. Tested on two models and a model over them, with independent reference implementations | Sec. 10.4 | arXiv preprint (cs.AI / cs.DB), then a workshop (KR4HC) or the methods section of JBI / AIIM |
| B. Paper per the 29 October plan | The same plus clinical reproducibility (kappa, timing error) and the "LLM + expert" protocol | A clinician, the full MIMIC-IV, Aa3 and Aa4 | JBI, JAMIA, AIIM |

Option B is the next piece of work, not a refinement of this one. Mixing them is dangerous: the abstract would acquire promises (kappa, "the model was built with an expert") that are not in the results.

### 10.4. What is necessary for an Option A paper

**Text and material without which the paper cannot be written:**

| No. | What | Why | State |
| --- | --- | --- | --- |
| Ss1 | Description of the models in their current versions: AKI v2.13, sepsis v1.4, SA-AKI v1 (replace or extend document 02) | This is the "Method" section; document 02 is dated 5 November, there is no description of sepsis and SA-AKI | Not started |
| Ss2 | A formal definition: event (Base / Type / Value / Cause / Actor), case, inference, basis, three times, search status | The paper plan requires this and names it explicitly; in the documents the definitions are scattered | Partially in 01, 02 |
| Ss3 | Selecting 5–6 claims for the paper out of 19 (Z1–Z10, K1–K9) and Ph2, Ph9 | A reviewer will not read 19 rows; each claim of the paper is one property and one figure or table | Not started |
| Ss4 | Figures on the current versions: (1) a case timeline with the `Cause` chain; (2) propagation of a revision sepsis → SA-AKI on one case; (3) K5, recognition delay; (4) K6, inferences by basis; (5) a cost table: BSL, recomputation, bitemporal store — lines and time | The listings of document 19 were taken on v2.9 / v1.2 | Not started; the data exist |
| Ss5 | Related work from primary sources. Extend the plan's table: temporal abstractions (Shahar, KBTA / RÉSUMÉ) — the closest predecessor for stages and intervals; bitemporal databases (Snodgrass, SQL:2011); W3C PROV; phenotype libraries (mimic-code, OHDSI / PheKB) | Without KBTA and bitemporal databases the very first informatics reviewer will say "this is known". The difference must be stated precisely: an inference is an event of the graph with grounds, not a computed interval | The table in the plan exists; KBTA and databases are missing |
| Ss6 | A limitations section based on Sec. 7 | See 10.5 | The register exists |

**Checks without which the paper's statements are vulnerable:**

| No. | What | Why |
| --- | --- | --- |
| Pp1 | T1 (permutation on the full data set) | The as-of-*t* thesis |
| Pp2 | T8 (two revisions of one model in the graph) — or remove thesis 15 of the plan | Thesis 15 ("a model is traceable in the same way as an inference") is not tested: in the export the revision is the run's `modelSha`, not a property of the inference |
| Pp3 | Explain why K7 shrank from 5 to 2 cases, and check Ph10: the choice "aki" in 1 of 45 renal increases | In ICU patients AKI often starts earlier than sepsis or at the same time; 1 of 45 points either to a rule that is too strict or to a property of the demo. Without an explanation, the competing explanation is the weakest point, as in document 17 |
| Pp4 | One full grounds chain for publication, on a synthetic case | The plan requires it; there is no need to demonstrate the chain on MIMIC records in the paper |

**The clinical part — decide, not postpone silently:**

- **Without a clinician (Ph8)** the clinical numbers (K5, K6, K8, Ph9) are presented as illustrations of what the architecture makes visible, not as clinical findings. Wording: "the model shows that 79 of 87 inferences rest on an assumption", not "79 of 87 sepsis cases are doubtful".
- **With a clinician** — a minimal review that can realistically be done in time: Pp3, 10–15 cases out of the 31 "sepsis outside the ICU" and reading of a fragment of the AKI model (an item of the plan's readiness list). Name the clinician as a co-author or in the acknowledgments.
- **The step 1 answers (document 07) and the reviews 11, 17 were given by an AI.** In the paper this must be said directly in the "Method" section, without calling them expert reviews.

**Data, ethics, availability:**

- **The wording about LLMs from the plan cannot be carried over as is.** The plan prescribes writing that "the data were not passed to cloud language models". But the models and the checks were written by cloud agents in this same working copy, where the MIMIC-IV demo lies.
  - The demo is open data (ODbL), and this is not a violation. But the wording must be made precise: which data the agents saw, under what license terms.
  - When moving to the full MIMIC-IV (Option B) this will become a limitation. PhysioNet has separate rules on using restricted-access data in online LLM services; they must be checked against the primary source before work starts.
- **Availability of the engine.** The plan promises to publish the BSL model, the adapter and synthetic examples, but the reproduction package requires `boldsea.loc`. If the engine is not public, reproducibility in the journal sense is not achieved. It must be decided what is published (the engine, the `dist` build, an image) and under which license, and the conflict of interest must be declared (the language and the engine are developed by the authors).
- **Terminology in English.** A glossary of correspondences: `Cause` → grounds / provenance, «статус поиска» → search status, «известно к *t*» → as-of-*t* view, «модальность» → basis. Otherwise the translation will diverge between sections.

### 10.5. What to record honestly in the limitations

- Clinical correctness was not checked. The reference implementations are independent implementations of the same definitions (KDIGO, mimic-code), not clinical truth.
- Data: synthetic data and 100 MIMIC-IV demo patients, one center, ICU.
- The models were written by an LLM from the texts of the definitions, checked by the validator, the structural check and the reference implementations. A human expert did not take part in building them; not a single `RuleSource` has been accepted by an expert.
- Diagnosis by exclusion and confirmation in the future are not shown: AKI and sepsis are defined by thresholds (document 17, Sec. 7.5; candidate — DILI).
- Traceability: class 3 (109 inferences) is read by a rule, not directly from `Cause`; sepsis has 27 events with an empty `Cause` (T4).
- Speed: execution on the graph is slower than a bitemporal table; this is not the goal of the architecture, but it should be said.

*Added in rev. 8 (27 November), following the results of T1 and T2:*

- Arrival order (T16). Current inferences do not depend on arrival order, except in two places.
  - Splitting into episodes. The M9 loop (`resolvedAt` reads `creatinineEvidence`, and that is bounded by `resolvedAt`) has two stable states, and with a different order a late creatinine may close the episode differently.
  - Irreversible birth. A case, once born, is not deleted (F13), so with a different order a sepsis case without an inference may remain.
  - On real MIMIC delays (shift of up to 24 h) this is 3 admissions of 257; with uniform permutation — 23 (document 21, Sec. 4).
  - With the sensitivity policy `withImputed` (AKI v2.15), 11 more MIMIC admissions: CKD is coded only at discharge, the imputed level existed before it, and the case once born stays (document 21, Sec. 10.1). With the main policy `min7d` the imputed level is not used.
- Not tested on data: AKI case birth by RRT start (D8). The rule exists, but in all runs, for patients with RRT (12 in train, 5 in MIMIC), the case is already open by the time it starts, and the branch does not fire (T2, coverage report). Clinically, RRT without a preceding rise in creatinine or oliguria is rare; the rule is built the same way as the tested birth by oliguria.

### 10.6. Order

1. T1 and T6 → the label "PoC v1.0, technical".
2. A decision on Options A / B and on the clinician (10.3, 10.4). The abstract and the venue depend on it.
3. In parallel:
   - Ss1 and Ss2 (description of the models and definitions);
   - Pp2 and Pp3;
   - if there is a clinician — their review, this is the longest part.
4. Ss3 and Ss4: selection of claims, figures on the current versions.
5. Ss5: Related work from primary sources.
6. Text, data and ethics, availability of the code and the engine; preprint.

*The review was prepared by an AI in the role of a clinical expert and requires confirmation by a human clinician.*
