# Expert review: stage 1 results, stage 2 plan and results

*Translated from the Russian original, which is not published in this repository.*

*A short analysis of documents 12–16 from the position of a clinical expert: what is confirmed, what is clinically significant, what is weak, what to do before the demonstration and how to finalise the PoC*

Rev. 2 (Sec. 7 added — a proposal for finalisation) · 20 November 2026 · Claude (AI) in the role of clinical expert · for [12-stage-1-claims.md](12-stage-1-claims.md), [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md), [14-stage-2-plan.md](14-stage-2-plan.md), [15-stage-2-claims.md](15-stage-2-claims.md), [16-stage-2-results.md](16-stage-2-results.md); continuation of [11-expert-review-and-development-proposals.md](11-expert-review-and-development-proposals.md)

---

## 1. Overall impression

The project has moved from "show that it works" to closed lists of claims with criteria that are fixed before the run and checked by scripts. For an architectural PoC this is the right form.

The second stage took the two main remarks of document 11 as its basis:
- 3.1 — AKI checks nothing beyond the stage;
- 3.3 — "why not SQL".

The second received an answer backed by a measurement, not a declaration.

## 2. Stage 1

- **Z9 (the maximum stage matched in 200 of 200) is a check of the implementation, not of the model.** It is named that way ("the implementation computes what is declared"). That is honest.
- **The Z4 gap is the most valuable finding of the stage.** It concerns the concept, not the technique. A ground checked in a condition or from an empty window does not get into `Cause`. This directly contradicts the concept's thesis "absence is an inference with a horizon and grounds" (01, Sec. 3.4). It was right to defer the decision until the second model.
- **The discrepancies at episode end (46 of 52) were created by the project itself.** The reference implementation already implements decision Ss7.2 ("stage 1 criteria are not met"), while the model still closes the episode by `resolutionFactor` = 1.25. This is not a clinical question (as marked in M5): the decision has been taken (document 07, "Review of the answers"); it remains to put it into the model or to declare it explicitly as an intentional difference.

## 3. Stage 2: choice of case

Sepsis next to AKI was chosen on good grounds, by counting the material in the demo.
- **VitalDB.** I accept the refusal ("competitors can do the same model on other data"): for the goal of the stage it is correct. For G7 on real data VitalDB remains the best source.
- **DILI** for the third stage — agreed.

## 4. Stage 2: clinically significant results

- **K6 is the strongest clinical result of both stages.**
  - 79 of 87 sepsis inferences rest on the assumption "baseline SOFA = 0".
  - For 56 suspicions in the ICU, mimic-code says "no sepsis" where there are simply no data.

  This is a known weakness of the Sepsis-3 operationalisation. The model makes it visible for each case. Such a result is of interest to clinicians without any ontology.
- **K5.** The delay in sepsis recognition (median 9–10 h) comes from the definition itself: the suspicion window looks forward. The laboratory contributes less than 3 h. This matters for early warning systems: a retrospective definition transfers poorly to real time.
- **K4 + `reference/sepsis/EFFORT.md` — an honest answer to "why not SQL".** On the core, BSL is not cheaper: ≈ 405 lines against ≈ 455 in Python. Grounds in Python also turned out to be cheap. The advantage shows elsewhere:
  - the as-of-*t* view: ≈ 10 lines against recomputation for every *t*;
  - revision with grounds;
  - shared grounds of two models.

  This is a correct and defensible position: the gain is in the history of inferences, not in staging.

## 5. Stage 2: weak points

1. **The comparison for K4 is so far against a weak baseline.** The bitemporal table in Python was not written (EFFORT.md: "not written"). While it does not exist, a reviewer will say that the comparison was with recomputation, not with the right architecture. It is worth writing: it will close the question for good, whatever the result.
2. **K7 is confirmed formally.** There are 5 cases, and the clinically interesting one (sepsis resting only on the kidneys with AKI that began earlier) is not in the demo. `renalAlternative` is a flag set by a rule, not a weighing of hypotheses. The clinically standard path here is to take the already started AKI into account in the baseline renal SOFA, not to set up a parallel hypothesis. For the demonstration I would honestly call it "two hypotheses side by side", not "a competing explanation".
3. **31 sepsis cases only in the model (`def:icu_only`, suspicion outside the ICU).**
   - Outside the ICU SOFA is assembled from sparse tests, without blood gases, hourly urine output and GCS. So there is more "not assessable" and more "baseline 0" assumptions.
   - Prophylactic antibiotic therapy gets into the suspicion (the same in mimic-code).

   These 31 cases are the first candidates for review by a clinician.
4. **M7 (weight in MIMIC is entered later than measured).** The answer to "what is correct" follows from the project's own principle of two scales:
   - recognition (`recognizedAt`) uses the weight known as of *t*;
   - clinical onset (the observation scale, `stageObservedAt`, onset by urine output) uses the weight at the moment of measurement, with retroactive revision.

   This is not a choice between options but both at once, each on its own scale.
5. **The decision on Ye1 / Ye2 is reasonable, except for class 3.**
   - Class 1 (a ground in `Condition` → in `SetValue`) is a simple rule, already applied (M6).
   - Ye1b ("what was searched for and not found": window, parameters, clock) is a conceptually correct request to the engine.
   - Class 3: the reading rule (`Cause` points to a property, the ground is its current value) works. But it means that `Cause` in the graph is not self-sufficient on its own: only the Aa1 export gives the correct chain. It must be done before the demonstration.
6. **There is still no clinician in the loop.**
   - The step 1 answers were given by AI, and they are not signed.
   - The sepsis model has 0 `RuleSource` with 122 validator warnings.
   - The sepsis model was written by an LLM from the text of the definitions; the defects were found by the validator and the structural check. For G6 this is good material, but without an expert.

## 6. What to do before the demonstration (R6)

1. The chain export (Aa1) with the reading rules of document 16, Sec. 4 — without it class 3 is misleading.
2. `RuleSource` at least on the inferences shown.
3. A bitemporal baseline implementation for K4.
4. Ss7.2 in the AKI model or an explicit declaration of the difference (M5).
5. Review by a clinician:
   - 31 sepsis cases outside the ICU;
   - a sample of the 79 "baseline 0" cases;
   - 5 K7 cases;
   - 3 admissions with ESRD only in the current one (M21101111, M22999601, M24698912).

## 7. Proposal for finalising the PoC

**Decision:** do not take a third disease into the PoC. Bring the two models (AKI and sepsis) to a technically complete implementation, state the result clearly and write it up as an article.

Why:
- the main idea is carried by two models on shared observations: the as-of-*t* view, revision with grounds, "unknown" ≠ "negative";
- a third disease of the same type (a criterion by thresholds and windows) will give one more confirmation, but not a new property;
- a reviewer's first questions will be about the comparison baseline, traceability and clinical checking, not about the number of diseases.

A third case is justified only for what threshold definitions cannot show: diagnosis by exclusion and confirmation in the future (Sec. 7.5).

### 7.1. Clearing technical debts

Sec. 6 is included here in full. The mandatory items are those without which the article's claim is vulnerable.

| No. | What | Which reviewer question it closes | Done when |
| --- | --- | --- | --- |
| Ph1 | Export of the chain "inference → records → rule" (Aa1) with the reading rules of document 16, Sec. 4 | "Can one go from an inference to the data?" Without the export class 3 is misleading | For any inference shown, the chain is built by a script from the export; class 3 is resolved by the reading rule |
| Ph2 | Bitemporal baseline implementation in Python (Aa5, K4) | "The comparison was with recomputation, not with the right architecture" | There is a table with valid and recording times, an as-of-*t* view and revision; lines and time are counted the same way as in `EFFORT.md` |
| Ph3 | AKI episode end per Ss7.2 (M5) or an explicit declaration of the difference | "Why does the model diverge from its own reference implementation?" (46 of 52 discrepancies) | Discrepancies with the reference implementation at episode end are explained one by one or removed |
| Ph4 | Remove `Immutable` from the case baseline (M1) | Revision by a late result is one of the main claims; for 4 train cases it is now blocked | `history` on `bench/` and `out/eval/` changes only intentionally |
| Ph5 | Tie-breaking in `MinBy` by `observedAt` (M3) | Reproducibility: the oracle and the ordinary run choose different observations | Oracle discrepancy for this reason — 0 |
| Ph6 | `RuleSource` on the shown inferences of both models (M4; sepsis now has 0) | "Where does the rule come from?" | Every inference in the figures and examples of the article refers to an item of KDIGO or Sepsis-3 |
| Ph7 | Reproduction package: engine and model revisions, fingerprints (D2), one script from data to the article's tables | Reproducibility | A clean working copy + MIMIC-IV demo → all the article's numbers |
| Ph8 | Review by a human clinician: 31 sepsis cases outside the ICU, a sample of the 79 "baseline 0", 5 K7 cases, 3 admissions with ESRD, a signature under the step 1 answers | "Who checked the clinical side?" | There is a review protocol, the discrepancies are classified |

**Not required for the article, described as a limitation:** Ye1b ("what was searched for and not found" in the grounds), Ye2, Ye4–Ye8, speed (Ss1–Ss4).

**Strengthening, recommended.** Cheap, the data already exist, and it gives a new property rather than a repeat:

- **Ph9. A model over the inferences of models: sepsis-associated AKI (SA-AKI, ADQI 2023 — AKI within 7 days of sepsis onset).**
  - The third model reads only the inferences of the first two, not the records.
  - It shows the propagation of revision. When a sepsis that rested on "baseline SOFA = 0" is revised by a late test, SA-AKI is revised with grounds after it. A retrospective query does not see this: it has no history of inferences.
- **Ph10. A competing explanation instead of the K7 flag.**
  - Question: did the renal SOFA rise because of sepsis or because of AKI that started earlier? The AKI model knows the episode onset; the choice relies on the order of events in time.
  - Done when the grounds of the choice are visible in `Cause` and both explanations are kept in the graph.

### 7.2. Statement of the results achieved

The results should be stated as a closed list of claims: each with a number, a source and a criterion. Below is the proposed list. The numbers are taken from documents 12 and 16; after Ph1–Ph10 they must be recomputed.

**What is shown:**

1. **Execution in availability-time order with no look-ahead** (Z1); running time on MIMIC-IV demo — 288 s for 257 admissions (Z10, Ss5).
2. **Revision by new events with grounds.** 788 of 821 differences on 48 counterfactual pairs are traced to the changed record (Z2, Z6).
3. **The as-of-*t* view is a query to the graph, not a recomputation:** ≈ 10 lines against recomputation for every *t* (K4).
4. **Two models on shared observations** with shared grounds, without copying data (K series). After Ph9 — also a model over the inferences of models.
5. **"Unknown" ≠ "negative" is visible for every case.** 79 of 87 sepsis inferences rest on the assumption "baseline SOFA = 0". For 56 suspicions in the ICU the retrospective reference implementation says "no sepsis" where there are no data (K6).
6. **Separation of time scales** (Z7). The sepsis recognition delay of 9–10 h comes from the definition, not from the laboratory (< 3 h) (K5).
7. **Agreement with independent reference implementations:** maximum AKI stage 200 of 200 (Z9); sepsis against mimic-code with discrepancy classes.
8. **Cost.** On the staging core there is parity (≈ 405 lines of BSL against ≈ 455 in Python). The gain is in the history of inferences, not in staging. After Ph2 — against the bitemporal baseline.

**What is not shown (the limitations section of the article):**

- **Traceability is partial (Z4).** Three classes of gap, their frequency on two models, the decisions taken (M6, Ye1b, the reading rule).
- **Diagnosis by exclusion and confirmation in the future.** Threshold definitions do not require it.
- **Clinical accuracy.** There is no kappa for stages and no check of onset against the generator's ground truth (G2, G7). Data: synthetic data and 100 demo patients.
- **Model construction by an LLM + an expert (G6).** The sepsis model was written by an LLM; a human expert did not take part in the loop (until Ph8).

Separately, it is worth saying plainly what the article does not claim: that BSL is simpler than SQL for staging, and that the models are clinically validated.

### 7.3. Writing it up as an article

**Type:** a methods article in medical informatics — architecture and a check on open data. Not a clinical study.

**The main idea in one sentence:** inferences about the disease course are events with grounds and an availability time; therefore the as-of-*t* view, revision and the coexistence of models become properties of the graph rather than separate engineering.

**Structure:**

1. Introduction: retrospective phenotypes (KDIGO, Sepsis-3 in mimic-code) transfer poorly to real time and do not keep a history of inferences.
2. Approach: three times, inference as an event with `Cause`, "unknown" ≠ "negative", plurality (the concept, document 01, condensed).
3. Implementation: BSL and the engine; the AKI and sepsis models; one code fragment for each property.
4. Check methodology: claims fixed before the run; reference implementations; counterfactual pairs; data (generator, MIMIC-IV demo).
5. Results: the list of Sec. 7.2.
6. Comparison with the baseline implementation (Ph2).
7. Discussion and limitations, future work (Sec. 7.5).

**Figures:**

- the timeline of one case: records in availability-time order, a stage transition, revision by a late test and the `Cause` chain (from Ph1);
- K5: distribution of the recognition delay, definition against laboratory;
- K6: structure of sepsis inferences by grounds ("observed" / "baseline 0" / "not assessable");
- after Ph9 — propagation of revision sepsis → SA-AKI on one case;
- cost table: lines and time, BSL against Python recomputation and the bitemporal baseline.

**Appendices:** reproduction package (Ph7), model texts, lists of claims with criteria (documents 12, 15).

**Where to submit (options):**
- Journal of Biomedical Informatics or Artificial Intelligence in Medicine — full version;
- AMIA Annual Symposium or a specialised workshop on knowledge representation in medicine (KR4HC) — short version, faster.

The choice depends on whether the clinician review (Ph8) is included: without it a workshop is more realistic.

### 7.4. Order of work

1. Ph4, Ph5, Ph3 — the AKI model; regression on `history`.
2. Ph1 — the chain export; the case timeline figure on top of it.
3. Ph2 — the bitemporal baseline, recomputation of K4.
4. Ph9, Ph10 — strengthening on the pair of models.
5. Ph6 — `RuleSource` on the shown inferences.
6. Ph7 — reproduction package, recomputation of all numbers in Sec. 7.2.
7. Ph8 — review by a clinician. Start in parallel with item 1: it is the longest item, and it does not depend on the code.
8. The text of the article per Sec. 7.3.

### 7.5. What next, after the article

The third case is **DILI (drug-induced liver injury)**. It is needed for two theses of the concept that the AKI + sepsis pair cannot show:

- **diagnosis by exclusion:** assessment by RUCAM requires ruling out other causes, and "no cause found" is an inference with a horizon;
- **confirmation in the future:** the diagnosis is finally confirmed by improvement after the drug is withdrawn.

The risk is in the data: in MIMIC-IV demo there are only a handful of such cases, and the full MIMIC-IV requires access through PhysioNet. The decision on the third case should be taken after checking the material. For G7 on real data VitalDB remains (Sec. 3).

## 8. Summary

The second stage turned the PoC from "the mechanism is executable" into "the mechanism gives what a retrospective query does not", and backed this with a measurement. Clinically the most valuable are K6 and K5. The competing explanation is shown most weakly, and there is still no clinician.

For finalisation I propose:
- close debts Ph1–Ph8;
- strengthen the pair of models (Ph9, Ph10);
- state the result as a closed list of claims with limitations;
- write it up as a methods article.

Take the third disease in a second work, for the sake of diagnosis by exclusion and confirmation in the future.

*The review was prepared by AI in the role of clinical expert and requires confirmation by a human clinician.*
