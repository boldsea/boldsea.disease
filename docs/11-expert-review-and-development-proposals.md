# Clinical expert review of the project and development proposals

*Translated from the Russian original, which is not published in this repository.*

*A clinician's view of the concept, the theoretical basis and the implementation of the PoC "AKI course by KDIGO in BSL"; cases and open data for the next experiments*

Revision 2 · 18 November 2026 · Claude (AI) in the role of clinical expert · to [01-concept.md](01-concept.md), [02-implementation-in-bsl.md](02-implementation-in-bsl.md), [03-poc-plan-and-resources.md](03-poc-plan-and-resources.md), [07-expert-brief-step-1.md](07-expert-brief-step-1.md), [08-stand-model-check-report.md](08-stand-model-check-report.md), [10-engine-changes-results.md](10-engine-changes-results.md)

---

## 0. Basis and frame of the review

**Revision 1** relied on documents 01–03, 07 and the adapter README as of 5 November 2026 (model v2), and on 10 trajectories from `generator/review/`.

**Revision 2** takes into account the state as of 7 November:
- the stand check report and fixes F1–F11 (document 08, diff 09);
- engine changes: packages A, B, C, reserves T-438 and T-435 (document 10);
- model v2.1 → v2.5 and Sec. 9 of document 02;
- the analysis of the expert's answers in document 07;
- MIMIC adapter version 2;
- the regenerated generator;
- the adjustment of the PoC goals in document 03.

The expert still has not looked at the model and generator code (knowledge firewall). Where a review item has changed, this is marked: **[removed]**, **[partially]**, **[stands]**, **[new]**.

**Frame.** The project lead clarified, and document 03 recorded on 6 November: the main goal of the PoC is the architecture and optimisation of executing the course model on boldsea. Accuracy against the reference implementation is a separate task, and the clinical gate conditions do not block the architecture work. AKI by KDIGO was chosen deliberately, as the simplest case, and moving to the concept level is planned. So the remarks of Sec. 3 are not complaints about the current step. They are a list of what will have to be closed so that the PoC result has something to present outside the project.

## 1. Overall assessment

The methodology is strong, and the frame of the claims is modest and honest. In the two days since the first review the implementation has matured noticeably:
- eleven model errors were found and fixed, some of them clinically significant;
- 6 of 10 problematic probes were closed in the engine;
- time on the short sets fell 2.5–11 times with unchanged inferences.

The model is no longer the main cost item.

The main conclusion of revision 1 stands. On AKI the PoC will show that the course model is **executable** and its inferences are **traceable**. It will not show that the event approach gives what cannot be obtained more simply. The new data give unexpectedly good material for answering this question (item 3.3).

## 2. Strengths

- **The choice of KDIGO for debugging.** Stage definition is temporal by its very nature, the correct answer is computable, there is an independent reference implementation (mimic-code). There is no better choice for checking the mechanism.
- **Three times: occurred, noticed, became available.** This is clinically real and underrated. G4 (the contribution of the laboratory delay) and G7 (the lag of "noticed" relative to "occurred") will give numbers interesting in themselves.
- **"Unknown" ≠ "negative" and the stage basis.** This is captured precisely. Clinical systems and prognostic models almost never have it.
- **Protection against circularity.** The knowledge firewall, the agreement threshold before the run, the frozen model on MIMIC demo.
- **Honest boundaries** (Sec. 5.5–5.6 of the concept).
- **Discipline of findings and regression [new].** Every model and engine change is checked over the full value history on the same sets (`bench/compare.cjs`: `final 0, history 0, новых значений 0` — "new values 0"). Every discrepancy is explained by a specific change. This separates optimisation from meaning, and it is rare.
- **Fixes F1–F11 are clinically substantive [new].** They are not only technique:
  - F2: a case without urine output was never resolved;
  - F1: RRT after resolution retroactively raised a closed episode to stage 3;
  - F4: stage 3 by RRT sometimes had a **negative** recognition delay — it would have spoiled G4;
  - F10: a positive creatinine in the hold window did not prevent resolution;
  - F11: 1.2 − 0.9 < 0.3 in binary arithmetic — a direct discrepancy with the reference implementation at a KDIGO threshold.

  F10 coincided with the expert's decision on Ss7.2, reached independently. This is the claimed "targeted correctability", shown on the implementation itself.
- **The model is dataflow, without a state machine [new].** Conditions read facts, not statuses. "The case is open" is the absence of `resolvedAt`, not a variable. This matches the ontology of the concept: the stage is derived from events, not an overwritable value.
- **The expert's decisions entered the work [new].** The step 1 decisions were passed to the reference implementation, the adapter and the generator on the same day; the summary table is in document 07. The threshold ≥ 4.0, RRT as stage 3 and the ban on looking ahead for body weight were already in the model. The median of the outpatient baseline was introduced in v2.3.

## 3. Weaknesses and risks

### 3.1. The current case hardly tests the theory [stands]

The KDIGO stage is a deterministic function of the series. The model and the reference implementation share definitions (D10), so the agreement of stages is almost tautological: discrepancies will be implementation errors, not a test of the disease model. With the adjustment of goals of 6 November this is a conscious choice, not an oversight. But for external presentation the item remains.

### 3.2. Assignment (G1) is trivial on AKI [stands]

A patient's creatinine in an episode window belongs to the episode almost by definition. The real difficulty of assignment is competing processes and an observation that is evidence now for one thing, now for another (TB / sarcoidosis in the concept). Within AKI the analogues would be:
- the cause: prerenal, acute tubular necrosis or nephrotoxic;
- a false creatinine rise (trimethoprim, sample artefact, noise in CKD);
- the transition AKI → AKD → CKD.

### 3.3. The question "why not SQL/CQL + provenance?" [stands, but material for an answer has appeared]

A bitemporal database together with FHIR Provenance also gives two times, grounds and no overwriting. There is no comparison yet. But the project already has two facts that make it substantive:

1. **Two "simple" implementations of the same KDIGO diverge by ~10 %.** The independent Python reference implementation and mimic-code in SQL agree on 89.5–90.2 % (kappa 0.86–0.87). An example is M24698912: the reference implementation has three episodes, mimic-code stage 0, the model one episode of stage 3. This is a strong argument for explicit, traceable grounds. When implementations diverge, the question "which observation and which rule gave the inference" becomes the main one, and in SQL it is hard to answer.
2. **The reference implementation (`reference/`) is an almost ready baseline implementation for comparison.** It is the same definitions in ordinary code. What is missing is the grounds of the inference and the behaviour with late data.

### 3.4. Implementation and thesis [partially removed]

| Remark of revision 1 | State as of 7 November |
| --- | --- |
| `Cause` contains everything read, not the decisive one | **Partially.** Condition reads are gone from `Cause` (Pp4, E5), the case has in `Cause` the observation that gave birth to it (Pp5), grounds are selected via `MinBy`/`MaxBy`. The deciding cause (E3, package D) is not yet done, so explicit grounds relations are still created by hand |
| The actor of the case header is `feed` (Ss1), although the thesis is "the inference belongs to the model" | **Stands.** E6 contradicts decision D-159; the question is open with the architect (Pp5.1). Rights are now restricted (F8): only a package from `feed` creates a case, `RuleSource` — only the expert |
| Workarounds: row order, readiness conditions, `DateTime` as text, `recalcHorizon`/`uoFrozen` | **Partially.** Intermediate values within a write are gone (package C, E1 PASS), "no future" is ensured by the replayer. The freeze of the creatinine windows was removed in v2.4 precisely because it hindered late results — the same concern as in item 4.5. `uoFrozen` and `recalcHorizon` are still in the model, although T-435, which made them necessary, is already done. `DateTime` is still text in the canonical format (control E11) |
| Performance: up to 862 s per admission, ~+1 s for each day | **Mostly removed.** Short sets 20.6 / 48.9 / 5.5 s against 52.2 / 186.9 / 62.2 s at the start (×2.5 / ×3.8 / ×11), the heavy synthetic patient — 16.8 s. The model is 27 % of the time, the rest is the engine. There is no full MIMIC run on the final engine and no measurement on 14 days yet; the last full run (v2, 6 November, 9 processes) gave a maximum of 2620 s |
| Binary arithmetic at thresholds [new] | Worked around by the tolerance `tolerance` = 1e-9, like the reference implementation's `EPS` (F11). The decision on decimal arithmetic (Pp10) awaits the architect |

### 3.5. G6 (reproducibility of construction) [stands, refined]

- Before step 2 the model went through versions v2 → v2.5, while the expert's decisions on Ss2, Ss6, Ss7 are planned for "model v1 at step 2". The boundary between what the model got before the construction protocol and what the LLM will build by the protocol is blurring.
- What softens this is that all v2.1–v2.5 changes, except the F fixes, are engineering ones, with `history 0`: the meaning did not change. This distinction should be made formal (item 4.7).
- The construction LLM knows mimic-code, and the firewall does not protect against this knowledge.
- The criterion "the expert reads the model without explanations" should be checked on a clinician who did not take part in the project.

### 3.6. Synthetic data [partially removed]

The generator regenerated all sets following the part A remarks (6 November); all four sets passed through the replayer. The clinician has not yet looked at the 10 updated trajectories. A sample of 10 is still small.

### 3.7. Confirmation by a clinician [new]

All step 1 answers were given by AI and put into work before signature. Document 03 allows this, since the clinical gates do not block the architecture. But before any external presentation a human clinician needs to:
1. sign or correct the step 1 answers;
2. look again at the 10 regenerated trajectories;
3. analyse three admissions with an ESRD code only in the current one: M21101111, M22999601, M24698912. The last is exactly the one where all three implementations diverge.

## 4. Proposals for the current PoC

| No. | Proposal | State as of 7 November |
| --- | --- | --- |
| 4.1 | **Comparison with the baseline implementation.** The same definitions in ordinary code with provenance; compare the effort of construction and change, readability for a clinician, completeness and accuracy of the grounds, behaviour with late data | Not started. Proposal: take the reference implementation `reference/` as the basis, add explicit inference grounds and revision on late data to it, and keep track of the effort. A separate comparison item is the analysis of the 10 % discrepancies of the reference implementation with mimic-code: which of them are visible from the model's grounds and which are not |
| 4.2 | **The main results are G4, G5, G7, not the agreement of stages** | Stands. After F4 the recognition delays are correct. Proposal: make the invariant `recognitionDelay ≥ 0` and `recognizedAt ≥ stageObservedAt` a validator rule, so that error class F4 does not return |
| 4.3 | **At least one non-trivial course element already on AKI** (AKD, false AKI in CKD) | Not started. Candidates are already in the data: three admissions with ESRD (item 3.7), P0003 from the generator review (CKD with fluctuations), patients with incomplete recovery (P0022) |
| 4.4 | **Readability check on an outside clinician** | Not started |
| 4.5 | **Prove the neutrality of technical parameters** | Partially: the creatinine freeze is removed (v2.4, `history 0`). Proposal: now that T-435 is done, remove `uoFrozen`/`recalcHorizon` in the same way and check `history 0`. Then not a single parameter without clinical meaning will remain in the model |
| 4.6 | **Audit of revision delays** as a practical direction; look for data with the time of diagnosis documentation | Stands |
| 4.7 | **[new] Formally distinguish engineering and clinical versions of the model.** An engineering change is `history 0` on the `bench/` sets and no new `RuleSource`; a clinical one is with a source and an expert decision. This is already done in fact; written into the protocol, the rule protects G6 and makes the construction protocol checkable | — |
| 4.8 | **[new] A full run of MIMIC demo v2 on the final engine** (with T-435) and a measurement on a 14-day admission — control numbers in place of the outdated 862 / 2620 s | — |
| 4.9 | **[new] Before the demonstration, settle the question of the case actor (E6 / D-159).** For an audit it matters to the clinician who made the inference: "the case was created by the data stream" reads as an error | — |
| 4.10 | **[new] Threshold arithmetic (Pp10).** Clinically it is correct to compare values at the precision with which the laboratory reports them (creatinine — 0.01 mg/dL). A tolerance of 1e-9 is equivalent to this on real data. Decimal arithmetic is cleaner, but for the PoC a tolerance is enough if it is the same in the model and the reference implementation | — |

## 5. Development: next cases

This section did not change following documents 08–10. One refinement: the engine has already got `Median`, `Pow`, `MinBy`/`MaxBy` and window pruning. So cases with long series (CGM, chronic scenarios) have become more realistic in terms of speed than it seemed on 5 November.

### 5.1. Selection principle

A new disease by itself adds little. Each next case should be chosen by which new property of the course model it tests.

| Property | What AKI by KDIGO lacks |
| --- | --- |
| Competing explanations | One observation is evidence now for one hypothesis, now for another (as TB / sarcoidosis) |
| Confirmation by the future | An event is recognised only after repeated confirmation N days later. The prospective inference contradicts the retrospective one, and this is directly the topic of the two times |
| A known moment of exposure on real data | G7 ("noticed" against "occurred") becomes measurable not only on synthetic data |
| "Not assessable" for a clinical reason | Rather than because of absence of data |
| Separation of episodes and relapses | Formal rules, more complex than Ss7.3 |

### 5.2. Candidates

| Condition | What it tests | Definition | Data |
| --- | --- | --- | --- |
| Perioperative AKI and contrast-associated AKI | The moment of exposure (surgery, contrast administration) is known, hence G7 on real data. A direct continuation of the current model | KDIGO + exposure time | VitalDB (open, ~6 thousand operations, creatinine before and after); MIMIC (cardiac surgery) |
| Sepsis (Sepsis-3) | Assignment: a SOFA rise ≥ 2 must be linked to infection, not to another cause. Baseline SOFA is the analogue of baseline creatinine. The "suspected infection" window is a temporal condition on both sides | Singer 2016; mimic-code has `sepsis3` | MIMIC-IV / eICU demo; PhysioNet Challenge 2019 (open, ~40 thousand patients, hourly data) |
| ICU delirium | "Not assessable" for a clinical reason: at RASS −4/−5 CAM-ICU is not performed. A fluctuating course. Competing explanation — sedation | CAM-ICU + RASS | MIMIC-IV (chartevents) |
| Heparin-induced thrombocytopenia | Dependence on history in pure form: a platelet drop on days 5–10 after heparin start means one thing, in the first day — another. Competing causes (sepsis, dilution) | 4T score | MIMIC (platelets, heparin, anti-PF4 in some patients) |
| Drug-induced liver injury (DILI) | Closest to the example from the concept: the diagnosis is made by the course — latency after drug start, response to withdrawal. Several suspected drugs, competing causes | RUCAM, R ratio, Hy's law | MIMIC (ALT, ALP, bilirubin, prescriptions) |
| Diabetic ketoacidosis | Formal onset and resolution (pH, bicarbonate, anion gap), an intervention protocol with transitions (IV insulin → SC) | ADA | MIMIC |
| Hypoglycaemia by CGM | Formal episodes: onset ≥ 15 min < 54 mg/dL, end ≥ 15 min > 70. Much data, sensor gaps — "unknown" | International consensus on CGM (ATTD) | D1NAMO, Shanghai T1DM/T2DM (open); OhioT1DM — by agreement |
| Tumour response (RECIST) | A structural analogue of the baseline: progression is counted from the nadir, not from the baseline value. Confirmation of response after ≥ 4 weeks | RECIST 1.1 | Project Data Sphere (control arms of trials, free registration) |
| Multiple sclerosis | A relapse is a new episode only if ≥ 30 days have passed since the previous one. Confirmed EDSS progression (after 3–6 months) — confirmation by the future | McDonald, CDP criteria | MSOAC (placebo arms, on application) |
| Transition AKI → AKD → CKD | A course over months, a change of regime without a change of nosology | KDIGO AKD/CKD, ADQI 16 | Full MIMIC-IV (readmissions, outpatient tests) |

### 5.3. Open data by access level

| Access | Datasets |
| --- | --- |
| No registration | MIMIC-IV demo, eICU-CRD demo, PhysioNet Challenge 2012 and 2019, VitalDB, D1NAMO, Synthea |
| CITI training + PhysioNet agreement (free, 1–2 weeks) | Full MIMIC-IV, eICU-CRD, HiRID; AmsterdamUMCdb (separate application) |
| On application | ADNI, PPMI, MSOAC, Project Data Sphere |

Two caveats:
- The four ICU databases (MIMIC, eICU, HiRID, AmsterdamUMCdb) are brought to a common schema via **ricu** (R) or **YAIB**. This is a good test of the concept's thesis "the recording standard is an adapter".
- **Synthea** is convenient for debugging a FHIR adapter. But its disease modules are themselves finite state machines of the course. For testing the model this is the worst kind of circularity: the model will reconstruct the Synthea module.

Access conditions are given according to the expert's knowledge. Before planning they need to be checked against the datasets' websites.

### 5.4. Proposed sequence

1. **Perioperative AKI on VitalDB.** The same model on other data, and G7 is measured on real patients for the first time.
2. **Sepsis or HIT.** The first real assignment with competing explanations, on the same MIMIC data.
3. **DILI.** Diagnosis by the course, closest to the idea of the concept. This is also the natural place to test the audit of delays: from the appearance of grounds to drug withdrawal.
4. **Chronic scenarios** (AKD → CKD, MS, oncology) — when long horizons and confirmation by the future are needed.

## 6. Outcome

As a check of executability the PoC was done conscientiously. Over 5–7 November it moved forward noticeably:
- the model was cleaned of errors that would have spoiled G4 and episode resolution;
- the engine closed most of the problems found on AKI;
- speed has stopped being the model's bottleneck.

For the PoC's success to mean something for the clinic and informatics, two results still need to be added to it:
- a comparison with a simple solution — there is now a basis for it (the reference implementation) and a strong argument (the ~10 % discrepancy of the reference implementation with mimic-code);
- at least one case where the course is more than a stage.

Before external presentation the clinician's signature under the step 1 answers and an analysis of the three flagged admissions are needed.

*The review was prepared by AI in the role of clinical expert and requires confirmation by a human clinician.*
