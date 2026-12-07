# Project analysis and recommendations for finalizing the PoC

*Translated from the Russian original, which is not published in this repository.*

**Version 1**

*An independent review of the idea, the implementation, the current state, the prospects and the plan for completing the PoC*

Rev. 1 · 20 November 2026; rev. 2 · 22 November 2026 — version 2 of the review added, with marks for what was done after it · to [01-concept.md](01-concept.md), [12-stage-1-claims.md](12-stage-1-claims.md), [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md), [14-stage-2-plan.md](14-stage-2-plan.md), [15-stage-2-claims.md](15-stage-2-claims.md), [16-stage-2-results.md](16-stage-2-results.md), [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md) and [reference/sepsis/EFFORT.md](../reference/sepsis/EFFORT.md)

**State as of 23 November.** Both versions of the review were written on 20 November. What of the recommendations was done after them:

| Recommendation | What was done | Where |
| --- | --- | --- |
| Chain export (Ph1 / Aa1) | Done 20 November: `eval/chain.cjs` with reading rules | [16-stage-2-results.md](16-stage-2-results.md), Sec. 5; [19-demonstration.md](19-demonstration.md), Sec. 2 |
| Demonstration R6 | Done: scenario and listings, rev. 5 — on AKI v2.9 and sepsis v1.2 | [19-demonstration.md](19-demonstration.md) |
| `Immutable` on the case grounds (Ph4 / M1), `MinBy` / `MaxBy` ties (Ph5 / M3) | Done 21 November: AKI v2.7, sepsis v1.2. `Immutable` on `lowerLimit` kept on purpose | [16-stage-2-results.md](16-stage-2-results.md), M1, M3 |
| Episode end per Ss7.2 (Ph3 / M5) | Done 21 November: AKI v2.8, discrepancies with the reference implementation at episode end 52 → 1; the remainder closed in v2.9 (M9) | [16-stage-2-results.md](16-stage-2-results.md), M5, M9 |
| Weight and AKI onset on real data (M7, M2) | Done 22 November: AKI v2.10, the regular MIMIC run matched the oracle run | [16-stage-2-results.md](16-stage-2-results.md), M7 |
| Bitemporal store (Ph2) | Done 22 November: `reference/sepsis/bitemporal.py`, one pass — 7.9 s against 55 s for full recomputation, matched full recomputation on 22,621 moments | [EFFORT.md](../reference/sepsis/EFFORT.md), stage 3 |
| `RuleSource` (Ph6 / M4) | Done 23 November: all 47 displayed inferences have it — 31 guideline items, 16 model rules with a decision number; 57 of 135 in total; not accepted by an expert | [16-stage-2-results.md](16-stage-2-results.md), M4 |
| Reproduction package (Ph7) | Done 23 November: `sh repro/run.sh` from raw data to the summary; about 50 claim numbers and the fingerprint of eight data sets are checked against the expected values. The status of `BSL-Spec-LLM.md` in git is not decided | [16-stage-2-results.md](16-stage-2-results.md), Sec. 6c; [repro/README.md](../repro/README.md) |
| SA-AKI — a model over the models' inferences (Ph9) | Done 22 November: the third model reads only the AKI and sepsis inferences. On the demo, the SA-AKI revision comes from AKI; from sepsis — in the counterfactual `delay_onset_pair` (32 of 36 variants) | [16-stage-2-results.md](16-stage-2-results.md), Sec. 6a |
| Competing explanation (Ph10) | Done 22 November: sepsis v1.3, choice by order in time with grounds in `Cause`, both hypotheses in the graph. On the demo, "aki" in 1 case; sepsis holds without the kidneys too | [16-stage-2-results.md](16-stage-2-results.md), Sec. 6b |
| Review by a clinician (Ph8), `deletedAt` in the engine | Not done. `deletedAt` went into the letter to the architect as option 3 of question Ye9.2 (23 November) | [20-questions-to-engine-architect.md](20-questions-to-engine-architect.md) |
| Engine backlog (Ye1b, Ye4, Ye5, Ye9) | Letter to the architect, 23 November: problem, minimal example, workaround in the model, options, question | [20-questions-to-engine-architect.md](20-questions-to-engine-architect.md) |

The text of the review below is left as is. In the state tables and in the recommendations, what was done is marked ✓.

---

## 1. Analysis of the idea

**Core of the concept:** move the disease course from a passive record of state (as in a hospital information system, openEHR `Problem/Diagnosis`, FHIR `Condition`) to an **executable object** (a temporal "regime") on top of an event graph (`boldsea` / BSL). Inferences about a record belonging to a case, a stage, a transition, a revision and the impossibility of assessment become events of the graph like any other, with a `Cause` field, an actor, a model and a recording time.

**Strengths of the idea:**
- **The advantage is located correctly.** Stage 2 honestly withdrew the thesis that BSL / the event ontology "computes stages better or more simply". On the staging core there is parity with a Python script (`≈ 405` lines in [model/sepsis.bsl](../model/sepsis.bsl) against `≈ 455` in [EFFORT.md](../reference/sepsis/EFFORT.md)). The real gain is in **the history of inferences as a property of the graph**: the as-of-*t* view ("what was known by *t*") costs `≈ 10` lines of filter with no recomputation, revision by late data does not erase the earlier conclusion, and two models share common observations and grounds.
- **Clinically meaningful artifacts of the mechanism.** Distinguishing "unknown" from "negative" (3VL / `⊥`) and separating the `observedAt` / `availableAt` scales gave not just a technical demonstration but substantive results on the MIMIC-IV demo:
  - 79 of 87 sepsis inferences rest on the assumption "baseline SOFA = 0" (`dependsOnAssumedBaseline`), and for 56 suspicions in the ICU `mimic-code` puts "no sepsis" where there are simply no data (`K6`);
  - the median sepsis recognition delay of 9.9 h is caused by the Sepsis-3 definition itself (confirmation by the future in the antibiotic–culture pair), while the laboratory delay gives `< 3` h (`K5`).
- **Non-invasive to the hospital information system.** The model works as an external supervisory/analytical layer over the stream of records without changing the hospital information system itself.

**Limitations and weak points of the idea (at the current stage):**
- Threshold definitions (KDIGO AKI, Sepsis-3) do not test the concept's theses about **diagnosis by exclusion** and **confirmation in the future by clinical response** (the tuberculosis → sarcoidosis case from [01-concept.md](01-concept.md)).
- The declared "LLM + clinical expert" cycle (`G6`) has so far been carried out only in its LLM + automatic checks part; a review by a human clinician has not been done.

---

## 2. Analysis of the implementation

The implementation is a mature engineering stand for testing the properties of the mechanism:

- **Models in BSL:**
  - AKI ([model/aki-course.bsl](../model/aki-course.bsl), v2.6, 687 lines) — went through several iterations of evolution, validation and regression;
  - Sepsis ([model/sepsis.bsl](../model/sepsis.bsl), v1.1, 439 lines + [model/sepsis-records.bsl](../model/sepsis-records.bsl)) — loaded as a second package on top of the same graph (`--with` in [replayer/README.md](../replayer/README.md)), without duplicating or changing the AKI records (`final 0, history 0`).
- **Checking infrastructure (`eval/`, `bench/`, `replayer/`, `reference/`):**
  - The model validator ([model/validate.cjs](../model/validate.cjs)), including rule 11 (checking that conditions were moved into `SetValue` after M6).
  - A profile-driven set of checks (`eval/structure.cjs`, `eval/counterfactual.cjs`, `eval/timescales.cjs`, `eval/slice.cjs`, `eval/plural.cjs`), state fingerprints (`eval/fingerprints/`, `bench/fingerprint.cjs`) for regression without storing heavy exports in git.
  - Two independent references: `mimic-code` in DuckDB and a baseline implementation in Python (`reference/` and `reference/sepsis/`).
- **Key architectural lessons of the implementation (important for the `boldsea` engine itself):**
  1. **The traceability gap (Z4 / Ye1–Ye2)** — the main constructive result of the PoC. Three classes of losses in `Cause` were found:
     - *Class 1 (conditions in `Condition`):* closed at the level of model style (M6 — moving checks into `SetValue`, checked by the validator).
     - *Class 2 (inference from absence / an empty collection):* the workaround in the model was judged false; a precise request to the engine was formulated, **Ye1b** (write the window bounds, parameters and clock into `Cause`).
     - *Class 3 (grounds changed while the value stayed the same):* left in the graph as is (so as not to multiply empty events), but needs a reading rule when exporting the chain (**Aa1**).
  2. **The silent strict miss (Ye5):** confirmed in practice while developing the sepsis model (`flag == "unable"` with `flag` absent gave `U`, and the GCS sum was not computed even once in 3210 records until the structural check caught it). For models generated by an LLM, diagnostics of such misses are critical.
  3. **Performance:** after the engine optimizations (`508dcf2c` → `b36a4751`), a run of 257 MIMIC demo admissions with both models takes `1309 s` (~22 min on 8 processes), which removed the early speed blocker.

---

## 3. Current state of the project

The project has gone through **both planned PoC stages** by the method of closed lists of claims (`Z1–Z10` and `K1–K9`), except for the final demonstration (**R6** of stage 2) and closing a number of technical and clinical debts.

| Area | Status | Key confirmations and open gaps |
| --- | --- | --- |
| **Stage 1 (AKI, `Z1–Z10`)** | Completed | 9 of 10 fully confirmed (including max stage agreement 200/200, 788/821 differences in the counterfactual, time 126 s on 200 train). `Z4` (traceability) — partially. |
| **Stage 2 (Sepsis + AKI, `K1–K9`)** | Completed (except R6) | All 9 claims confirmed (`K1–K9`): non-interference `final 0, history 0`, shared grounds (`K2`), 200 as-of-`t` views with 0 differences (`K4`), separation of scales (`K5`), 79/87 "baseline zero" (`K6`), analysis of discrepancies with `mimic-code` (`K8`). |
| **Debt M6 (case birth)** | Closed (20 Nov) | Applied in AKI v2.6 and sepsis v1.1; class 1 of the Z4 log brought to 0. |
| **Chain export (Aa1 / R6)** | ✓ Done 20 November (`eval/chain.cjs`); R6 — [19-demonstration.md](19-demonstration.md). As of 20 November: **not done** | Critical: because of class 3 and class 2, the raw graph without an export script applying the reading rules ([16-stage-2-results.md](16-stage-2-results.md), Sec. 4) does not give a complete and honest chain. |
| **Bitemporal store (Ph2)** | ✓ Done 22 November (`reference/sepsis/bitemporal.py`, [EFFORT.md](../reference/sepsis/EFFORT.md), stage 3). As of 20 November: **not done** | In [EFFORT.md](../reference/sepsis/EFFORT.md) the K4 comparison is against recomputation from scratch (56 s), not against a bitemporal table in Python. |
| **AKI debts (M1, M3, M5)** | ✓ Done 21 November (AKI v2.7, v2.8; sepsis v1.2). As of 20 November: **not done** | `Immutable` on the case grounds (`M1`), nondeterminism of `MinBy`/`MaxBy` ties with equal values (`M3`), episode end discrepancy with the reference implementation (`M5`: 46 of 52). |
| **Clinical validation (Ph8)** | **Not done** | The review in [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md) was given by an AI. A live clinician has not signed the answers and has not reviewed the 31 sepsis cases outside the ICU / 5 K7 cases. |

*Note on the repository (closed 26 November):* `BSL-Spec-LLM.md` is maintained in the engine repository — `boldsea.loc/docs/specs/BSL-Spec-LLM.md`; this repository has no copy of it and needs none (document 22, B5).

---

## 4. Prospects of the project

The project's prospects are strong, provided it is positioned not as "yet another score calculator" but as **an infrastructure for auditing and traceable monitoring of disease courses**:

1. **Nearest scientific and methodological value:** publishing a methodological paper in medical informatics (the *Knowledge Representation in Medicine* track / JBI / AIM / AMIA). Material of rare rigor has already been accumulated for it: criteria fixed before the run, counterfactual checks, the as-of-*t* view and an honest comparison of effort.
2. **A practical niche without medical device (SaMD) status:** **retrospective audit of diagnostic delays and data quality** (Sec. 6 in [01-concept.md](01-concept.md)). Measuring the gap between the moment sufficient grounds appear in the stream (`recognizedAt` / `availableAt`) and the actual recording of a diagnosis or a revision of therapy — a task for quality services and clinical research on exported data (through an openEHR / FHIR adapter).
3. **Development of the `boldsea` language and engine:** the PoC served as a strong stress test for `eventflow-core` (it yielded `Let`, `MinBy`/`MaxBy`, `Union`, and exposed the need for `Ye1b` and `Ye5`). Fixing `Ye5` (diagnostics of silent strict misses) will directly raise the reliability of generating models with an LLM.
4. **The next clinical frontier (after the PoC):** moving to the full MIMIC-IV (with credentialed access) or VitalDB, and the **DILI (drug-induced liver injury)** case — it will allow testing theses not available on AKI and sepsis (diagnosis by exclusion with RUCAM and confirmation by improvement after withdrawal).

---

## 5. Recommendations for finalizing the current PoC

The plan proposed in [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md) (items `Ph1–Ph10`) is built correctly: **a third disease (DILI) does not need to be taken into the current PoC**. Below is a prioritized order of finalization, split into a mandatory minimum and optional strengthening.

### Step 1. Close the mandatory technical debts of the models
1. ✓ *(21 November, AKI v2.7, sepsis v1.2)* **Remove `Immutable` from the AKI case grounds (`Ph4` / `M1`)** and **add a secondary key `observedAt` to `MinBy`/`MaxBy` in both models (`Ph5` / `M3`)**. This will remove the blocking of revision by a late result and the dependence of the choice of grounds on the feed order (oracle against regular run).
2. ✓ *(21 November, AKI v2.8; the counterfactual was not rerun in full)* **Fix or explicitly record the AKI episode end discrepancy (`Ph3` / `M5`).** It is simpler to put the agreed rule Ss7.2 into `model/aki-course.bsl` (or document `resolutionFactor` as an intended difference, if the AKI model is no longer edited). Update the fingerprints `eval/fingerprints/` and rerun the counterfactual after `M6`.
3. ✓ *(23 November)* **Set `RuleSource` at least on the key/demonstrated inferences (`Ph6` / `M4`)** in `model/sepsis.bsl` (currently 0) and the 1 missing inference in `model/aki-course.bsl`.

### Step 2. Build the demonstration and evidential minimum (`R6` + defense against criticism)
4. ✓ *(20 November, `eval/chain.cjs`)* **Implement the export of the chain "inference → records → rule" (`Ph1` / `Aa1`).** This is the **main blocker** of the demonstration: without a script implementing the reading rules from [16-stage-2-results.md](16-stage-2-results.md) (Sec. 4 — resolving class 3 by the current value and marking class 2 "from absence"), traceability on real cases cannot be shown convincingly.
5. ✓ *(22 November, `reference/sepsis/bitemporal.py`)* **Write a compact bitemporal table in Python in `reference/sepsis/` (`Ph2`).** While the K4 comparison goes only against recomputation from scratch (`56 s`), any technical reviewer will object that this is not how it is done in production in SQL/Python. Implementing a simple bitemporal schema and counting its lines/complexity in [EFFORT.md](../reference/sepsis/EFFORT.md) will close the K4/K8 question for good.
6. ✓ *(23 November; the status of BSL-Spec-LLM.md decided 26 November: the file is in the engine repository)* **Assemble a single reproduction package (`Ph7`)** — one script/command that, on a clean copy with the MIMIC-IV demo, reproduces the key tables and metrics (and decide the status of `BSL-Spec-LLM.md` (engine repository, `boldsea.loc/docs/specs/`) in git).

### Step 3. Strengthening and external checking (according to the finalization goals)
7. ✓ *(Ph9 — 22 November, [16-stage-2-results.md](16-stage-2-results.md), Sec. 6a)* **Strengthening `Ph9` (SA-AKI — sepsis-associated AKI, on top of the inferences of two models)** — recommended if resources allow: a small add-on that for the first time shows a *cascading revision* (revision of sepsis → automatic revision of SA-AKI), which flat SQL queries do not have. **Item `Ph10` (the K7 competing explanation)** can be left as an option: on the 100 demo patients there are few clinically clean cases, so it is more honest to state the result as "the mechanism of two hypotheses side by side".
8. **Targeted review by a human clinician (`Ph8`):**
   - if the PoC is finalized as a **journal paper**, a protocol of review by a clinician (31 sepsis cases outside the ICU, a sample of the 79 "baseline zero", 5 K7 cases) cannot be avoided;
   - if the PoC is finalized as an **internal architectural stage** before moving to full data or to a partner with openEHR/FHIR, it is enough to record the absence of a live clinician in an explicit limitations section of the PoC.

### PoC completion criterion
The PoC can be considered **fully completed** when **Steps 1 and 2** (`Ph1–Ph7`) are done, the summary table of claims is recomputed (taking `v2.6` / `v1.1` into account), and the demonstration **R6** (1–2 illustrative cases with a full `Cause` chain, an as-of-*t* view and a revision, for example `M22987108` and `M22081550`) is reproduced with one command from the repository.

**Version 2**

Below is an independent review of the `boldsea.disease` project based on the documents in `docs/` and the current state of the code/models.

---

## 1. Analysis of the idea (concept)

The key idea ([01-concept.md](01-concept.md)) is to shift the focus of medical informatics from **the state at a point** to **the disease course as an executable event object** with explicit separation of time scales, traceability (`Cause`) and three-valued logic ("unknown" ≠ "negative").

### Strengths of the concept
- **It captures a real pain of retrospective phenotypes precisely.** Definitions such as KDIGO and Sepsis-3 in `mimic-code` are formulated and computed retrospectively over the whole admission table. When moved to a stream, they break: they hide availability delays, substitute normality for missing data, and do not keep the history of revisions.
- **Mature positioning.** Section 5.6 of the concept ("wording we avoid") cuts off the typical hype ("explainable AI", "diagnoses earlier than the doctor", "formal = correct"). The gain is stated not as "more accurate" but through **structural properties of the inference graph**: the as-of-$t$ view, localizable revision, grounds shared between models.
- **Methodological discipline.** Closed lists of claims before the run ([12-stage-1-claims.md](12-stage-1-claims.md), [15-stage-2-claims.md](15-stage-2-claims.md)), a firewall between the generator/reference implementation and model development, honest accounting of effort ([EFFORT.md](../reference/sepsis/EFFORT.md)).

### Conceptual tensions and risks
1. **The gap between "regime" and threshold criteria.** In [01-concept.md](01-concept.md) a disease is defined as a pathological *regime* (a closed loop, damping/escalating). Both implemented models (KDIGO, Sepsis-3) are still formal threshold protocols on time windows. This is justified for a PoC (there is an objective reference), but when presenting externally it is important not to promise more than has actually been tested.
2. **The untested "LLM + expert" cycle (G6).** At the moment both the model development and the "expert review" ([17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md)) are done by an AI. This is an "echo chamber" risk: the model assumptions and their clinical significance have not yet been checked by a live clinician.
3. **Incomplete self-sufficiency of `Cause` in the graph.** The thesis "an inference is itself a grounds chain" ran into two systemic limitations of the event engine in practice:
   - inferences from absence (empty windows) have an empty `Cause` (Ye1b);
   - when the grounds change without the inference value changing, `Cause` in the graph keeps pointing to the *earlier* event (class 3 / Ye2), so the correct chain is reconstructed only by an external reading rule (Aa1).
   This is a reasonable engineering compromise, but it must not be hidden — it should be described explicitly as the semantics of the graph.

---

## 2. Analysis of the implementation

### What was done especially well
- **Two full executable models on a shared graph:** AKI v2.6 ([aki-course.bsl](../model/aki-course.bsl), 687 lines) and Sepsis-3 v1.1 ([sepsis.bsl](../model/sepsis.bsl), 439 lines + a records layer). The second model is connected on top of the first one's graph without interference (`final 0, history 0` on `bench/` and the MIMIC demo).
- **A universal verification loop:** regression fingerprints (`bench/fingerprint.cjs`), check scripts parameterized by profiles (`eval/profiles/aki.cjs`, `sepsis.cjs`), independent Python reference implementations and a DuckDB comparison with `mimic-code`, counterfactual sets, the validator [validate.cjs](../model/validate.cjs) (already with rule 11 for traceability class 1).
- **Real co-evolution with the engine (`eventflow-core`).** The PoC worked as a tough benchmark for `boldsea`: packages A, B, C, T-435, `Let` were completed ([10-engine-changes-results.md](10-engine-changes-results.md)). The MIMIC demo run for AKI sped up from 86 minutes to 288 seconds (~×18).

### Weak points and technical debt of the implementation
1. **Performance relative to the imperative baseline.** A run of AKI + sepsis on 257 MIMIC demo admissions takes 1309 s (in 8 processes), the oracle 4506 s. In Python, the retrospective computation takes 1 s, and full recomputation at each arrival moment 56 s ([EFFORT.md](../reference/sepsis/EFFORT.md)). For a PoC and offline audit this is acceptable, but for real-time monitoring in a large ICU it is still a barrier.
2. **The K4 view relies on interception in the replayer.** [EFFORT.md](../reference/sepsis/EFFORT.md) honestly notes that the engine itself does not store the moment an event is revoked — the `deletedAt` field is added in [replay.cjs](../replayer/replay.cjs) by substituting `markDeleted`. If one claims "the bitemporal view is a property of the graph", this must either be moved into the engine itself or stated explicitly.
3. **Fragility of 3VL under LLM authorship (Ye5).** The defect with `flag == "unable"` (gave `U`, because of which the GCS sum was not computed even once out of 3210) showed that a "silent strict miss" in BSL is not caught by syntax and can silently zero out a whole block of clinical logic.
4. **Unclosed defects in the AKI model** *(as of 20 November; M1, M3, M5 done 21 November)*:
   - `Immutable` on `caseBaselineObservation` / `caseBaseline` / `lowerLimit` (M1) breaks revision by a late result in 4 `train` cases;
   - nondeterminism of `MinBy` with equal values (M3) produces false discrepancies with the oracle;
   - the AKI episode end diverges from the model's own reference decision Ss7.2 (M5: 46 of 52 discrepancies);
   - after the M6 fix (v2.6 / v1.1) the counterfactual was not rerun ([16-stage-2-results.md](16-stage-2-results.md));
   - `RuleSource` is almost absent (M4: 1/57 for AKI, 0 for sepsis).

---

## 3. Current state of the project

The project is at the point of **technical maturity of the mechanism**, but **short of the stage of a presentable artifact**:
- **Stage 1 (AKI, Z1–Z10):** 9/10 confirmed, Z4 — partially; after M6, class 1 of the Z4 gap is closed in both models.
- **Stage 2 (Sepsis next to AKI, K1–K9):** 9/9 confirmed; step R6 (demonstration) remains.

### The strongest results already obtained
1. **K6 — the epistemics of Sepsis-3:** 79 of 87 sepsis inferences rest on the hidden assumption `baseline SOFA = 0`, and for 56 suspicions in the ICU `mimic-code` gives "no sepsis" when data are missing. This is a strong, self-contained clinical-informatics result, understandable without diving into the ontology.
2. **K5 — the nature of the recognition delay:** the median delay of 9–10 h is caused by the Sepsis-3 definition itself (confirmation by the future), not by data delay (< 3 h).
3. **K1 + K2 + K4 — plurality and the view:** two models on shared observations without duplicating data, and 200 exact as-of-$t$ views (0 discrepancies with a truncated rerun).
4. **An honest answer to "why not SQL/Python":** parity on the core (~405 vs ~455 lines); the advantage is in the history of inferences, views and model composition.

### The main weak points right now
- ✓ *(done 20 November)* **There is no export of the chain `inference → records → rule` (Aa1 / R6)** — the main proof of the concept for an external reader.
- ✓ *(done 22 November, Ph2)* **A weak baseline for comparison in K4:** no bitemporal table is implemented in Python; the comparison is against naive full recomputation.
- **The formal character of K7:** in the MIMIC demo there is not a single case where sepsis rests only on the kidneys with preceding AKI; the current implementation is more a marker of "two hypotheses side by side" than a full competing explanation.
- **No live clinician in the loop.**

---

## 4. Prospects of the project

1. **Nearest (3–6 months) — a methodological publication and an open reference package.**
   The material is already ~80% ready for a paper in medical informatics (AMIA / KR4HC — faster and without a strict requirement of clinical validation; JBI / AIM — with a clinician's review and the bitemporal baseline added). The main contribution of the paper: *an executable event graph with 3VL and `Cause` as an architecture for prospective/bitemporal clinical phenotypes*.
2. **The first applied niche — audit of quality and diagnostic delays (without medical device status).**
   The most realistic practical application: retrospective analysis of exports (FHIR/openEHR/hospital information system) — "what was known to the doctor by moment $t$", how much time passed from the appearance of grounds to action, where decisions relied on incomplete data. Here SaMD certification is not needed and an execution latency of seconds is not critical.
3. **The second applied niche — reproducible research phenotyping (research cohorts).**
   Over the full MIMIC-IV / eICU / OMOP, models with an explicit `notAssessable` and binding to the model version solve the real problem of cohort bias due to implicit imputation "missing = normal".
4. **Platform value for `boldsea`.**
   The medical case has already given the engine transactionality, optimization of window subscriptions and `Let`. Further requests (Ye1b, a standard `deletedAt`, 3VL diagnostics) are universal requirements of any serious event-sourcing/CEP engine.
5. **What should not be planned for the next step:** real-time bedside CDS (regulation, latency, cost of integration with the hospital information system) and "a third disease for the sake of numbers". The next substantive leap after publication is either **the full MIMIC-IV / VitalDB** (where real K7 cases and a test of G7 will appear), or **DILI (RUCAM)** / a chronic course with revision of a diagnosis by exclusion.

---

## 5. Recommendations for finalizing the current PoC

The strategic conclusion of [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md) — **do not take a third disease into the current PoC** — is entirely right. But the Ph1–Ph10 plan should be prioritized more strictly, so as not to get stuck in scope expansion.

### Mandatory for closing the PoC (Must-have)

1. ✓ *(20 November: `eval/chain.cjs`, walkthroughs — [19-demonstration.md](19-demonstration.md))* **Close R6 / Aa1 — an exporter of the chain `inference → grounds → records → rule`.**
   Make a CLI script (for example, `eval/trace.cjs`) that, given a `patientId` and an inference, builds the full chain applying the reading rules from [16-stage-2-results.md](16-stage-2-results.md) (resolution of class 3, marking inferences from absence, nested properties of a transition). Prepare on its basis 2–3 reference walkthroughs of real admissions (for example, `M22987108` and the case with a revision from K4, `M22081550`).
2. ✓ *(22 November: `reference/sepsis/bitemporal.py`, [EFFORT.md](../reference/sepsis/EFFORT.md), stage 3)* **Write an honest bitemporal baseline in Python (Ph2).**
   Add to `reference/sepsis/` a compact bitemporal store of inferences (`valid_at` / `recorded_at` / `retracted_at` + provenance) and record the real lines of code, complexity and time in [EFFORT.md](../reference/sepsis/EFFORT.md). This will close the main argument of engineer reviewers ("you compared with naive recomputation").
3. ✓ *(21–22 November: AKI v2.7–v2.10, sepsis v1.2; the counterfactual was not rerun in full)* **Put the AKI model in order and redo the counterfactual (Ph3, Ph4, Ph5).**
   - Remove `Immutable` from `caseBaselineObservation`, `caseBaseline`, `lowerLimit` (M1).
   - Add a secondary key by `observedAt` to `MinBy`/`MaxBy` in both models (M3).
   - Synchronize the AKI episode end with decision Ss7.2 (M5) **or** record the current rule as intended in both places — the main thing is to remove the situation "the model diverges from its own reference implementation in 46 cases".
   - Rerun the counterfactual on the current v2.6 / v1.1 (it has not been restarted since M6). ✓ *(26 November: full `repro/run.sh`, 852 differences, all traceable)*
4. *(open; document 21, Sec. 4: check on events deleted together with their parent)* **Clarify the status of `deletedAt` (K4).**
   Either move the recording of the revocation commit number into the `boldsea.loc` engine itself (a minimal change that removes the hack with substituting `markDeleted` in [replay.cjs](../replayer/replay.cjs)), or describe explicitly in the methodology that the view relies on the metadata of the commit log.
5. ✓ *(23 November: package; final report — no)* **Assemble a single reproducible package (Ph7) and the final PoC report.**
   One script/Makefile that, from the `MIMIC-IV demo` + synthetic data, reproduces all final tables and checks the fingerprints, plus a final summary document (closed list of claims, numbers after the fixes, an honest limitations section).

### Desirable, but must not block the technical release of the PoC (Should-have)

6. ✓ *(23 November: all displayed ones; fully — no, 57 of 135)* **Fill in `RuleSource` (Ph6)** — at least for all rules that appear in the demonstration chains (and better fully, so that `validate.cjs` passes with 0 warnings).
7. *(not done: the engine's warnings channel and static rules were dropped, document 21, Sec. 5; the rule is written into the specification)* **Add a static check for the "silent strict miss" (analogous to Ye5) to [validate.cjs](../model/validate.cjs).** While Ye5 waits for a decision in the engine, a simple static check for strict comparisons on optional attributes will protect the models from repeating the `gcsUnable` bug.
8. **Bring in a live clinician (Ph8) as a separate track.** Do not block the closing of the technical part of the PoC with it (record "technical PoC v1.0"), but prepare a compact package for them to review in 2–3 hours: the 31 sepsis cases outside the ICU, a sample of the 79 "baseline zero", 5 K7 cases and approval of the step 1 answers.

### What to do ONLY after a quick check of the data (Optional)

9. ✓ *(Ph10 — 22 November, Sec. 6b of document 16; Ph9 — 22 November: on the demo the sepsis onset is not revised, so propagation from sepsis is shown with a counterfactual; [16-stage-2-results.md](16-stage-2-results.md), Sec. 6a)* **Ph9 (SA-AKI — a model over the models' inferences)** and **Ph10 (rewording of K7).**
   Unlike [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md), I do not recommend including Ph9 in the mandatory plan "blindly". First, spend 15 minutes checking on the current MIMIC demo exports **whether there are at least 1–2 real cases** where a late record revises sepsis (or AKI) and this changes the SA-AKI status in cascade.
   - If such a case exists in the data — Ph9 will become the strongest highlight of the paper (cascading revision across models).
   - If there is none in the demo — Ph9 will repeat the weakness of K7 ("the mechanism is written, there is no live example"), and it is better not to spend time on it until moving to the full MIMIC-IV.
   - For K7 it is simpler and more honest to rename the wording right away to "coexistence of hypotheses with shared grounds" instead of "competing explanation", than to try to squeeze out of 5 demo cases what is not in them.

### What to leave deliberately outside the PoC
- A third disease (DILI), VitalDB, the full MIMIC-IV.
- Optimization of engine performance (Ss1–Ss4) and large changes to the core (Ye1b, Ye4, Ye6, Ye8) — package them as a structured backlog for `boldsea.loc` and a *Limitations / Future Work* section of the final document.
