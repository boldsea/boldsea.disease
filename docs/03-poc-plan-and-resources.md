# PoC "AKI Course" on synthetic data: plan and resources

*Translated from the Russian original, which is not published in this repository.*

Revision 2 · 5 November 2026 · to [01-concept.md](01-concept.md), [02-implementation-in-bsl.md](02-implementation-in-bsl.md) and [04-step-0-check.md](04-step-0-check.md). Step 0 is done.

> **Stage 1 archive (19 November 2026).** Stage 1 is complete on the mechanism claims — [12-stage-1-claims.md](12-stage-1-claims.md); results and debts — [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md). Steps 2–6, the gates and the expert resources below are no longer the working plan.

---

## 1. Goal and deliverables

**Goal adjustment (6 November 2026).** The main goal of the PoC is architecture and optimization: run the course model on the boldsea engine fast and traceably, while working out model-building techniques, the replayer and the requirements for the engine. Diagnostic accuracy against the reference implementation is a separate task, and that is what the clinician is needed for. Therefore the clinical conditions of the gates (V1: expert sign-off, plausibility of trajectories; the accuracy thresholds G1, G2, G7 and the MIMIC cross-check) do not block the architecture work. Speed is measured on the short sets in `bench/` (a run takes minutes); full runs are control runs only.

The PoC is complete when three conditions hold: the KDIGO AKI course model is built reproducibly; it is executed over a stream of records the system did not see while it was being built; each of its inferences traces back to records and rules. The main data are synthetic, with a cross-check of the frozen model on the open MIMIC-IV demo.

Output artifacts:

1. **AKI model in BSL** — the `AKI Course` application with a `RuleSource` for every rule and a version log.
2. **Synthetic history generator** with a scenario specification, and an independent **KDIGO reference implementation** (Python).
3. **Replayer** (Node, in-memory engine: feed in availability-time order with clock ticks) and **adapter** MIMIC-IV demo → canonical stream.
4. **Building protocol** — how the expert and the LLM built and edited the model, how many iterations there were, which discrepancies led to which edits.
5. **Report on hypotheses G1–G7** — for each: metric, reference, value, analysis of discrepancies.
6. **Traceability demonstration** in the boldsea UI — chains "inference → records → rules" for 5–10 cases, including a counterfactual pair and a "not assessable" case.

Superiority over existing staging methods is neither tested nor claimed.

## 2. Data

### 2.1. Synthetic history generator

**Principle:** the generator models physiology, not KDIGO. Otherwise the model would reconstruct the generator (a vicious circle, see the concept, item 5.2).

- **Hidden trajectory.** The fraction of normal GFR `g(t)` is piecewise: baseline → injury (drop to `g_min` within hours) → plateau → recovery (exponential towards `g_rec`, where `g_rec < 1` means an outcome with loss of function). For CKD the baseline creatinine is higher and `g` is below one.
- **Creatinine kinetics:** `dS/dt = k · (S_base − g(t) · S)`, `k ≈ ln 2 / 4 h` (a one-compartment model in the spirit of Waikar & Bonventre, 2009). KDIGO stages are not computed in the generator.
- **Observation.** Analytical noise, CV 3–5 %. Sampling rhythm: ICU — every 6–12 h, ward — every 12–24 h. Outpatient history — 0–4 values within 7–365 days before admission.
- **Availability.** `availableAt − observedAt` is lognormally distributed (median ≈ 1.5 h); 3 % of results have a delay of 6–24 h.
- **Urine output.** Hourly, proportional to `g(t)` with noise; 10 % of hours are missing. Body weight is known for 80 % of patients.
- **Interventions.** Nephrotoxic drugs in ~30 % of patients (start and stop); RRT — per scenario.
- **Generator truth:** onset time of the injury, episode intervals, scenario class. Used only for evaluation.

**Scenario classes** (shares in the sample):

| Class | Content | Share | What it tests |
| --- | --- | --- | --- |
| S1 | No AKI, stable creatinine | 20 % | False positives |
| S2 | Stage 1 by rise within 48 h, resolution | 12 % | G2, Ss7 |
| S3 | Stage 2–3 by ratio to baseline within 7 days | 12 % | G2, Ss6 |
| S4 | Admission with high creatinine and no history | 8 % | G5 ("not assessable" until a repeat measurement) |
| S5 | CKD with stably high creatinine, with and without outpatient history | 12 % | G3, G5 |
| S6 | AKI → resolution → recurrence within the same admission | 8 % | G1, Ss7 |
| S7 | Stage 3 with RRT | 6 % | Basis `observed` |
| S8 | A late-available result changes the stage retroactively | 6 % | G4, revision |
| S9 | Borderline rises of 0.25–0.35 mg/dL under noise | 8 % | Robustness, analysis of discrepancies |
| S10 | AKI by urine output only; weight known or not | 8 % | Urine output branch, G5 |

**Size and split.** 500 admissions: training set 200, tuning set 100, test set 200, split by patient. For the counterfactual test, 1–2 history variants are built for 30 test patients: an early measurement removed or shifted, outpatient history added.

**Knowledge firewall.** The generator is written by the data developer, in a separate LLM context. The model-building side (lead, expert, building LLM) sees neither the code, nor the parameters of the generator, nor the class shares. The expert sees only 10 generated trajectories, to judge plausibility (step 1). The model is built from the KDIGO text and from examples the expert wrote.

### 2.2. Reference implementation

An independent KDIGO implementation in Python (data developer) in two variants:

- **prospective** — at each moment only past data, baseline `min7d`. The threshold is checked against it;
- **retrospective** — following the mimic-code conventions (`kdigo_creatinine`, `kdigo_uo`, `kdigo_stages`), including look-ahead when estimating the baseline. Comparing with it shows what the ban on the future changes.

Discrepancies are analysed, not written off: the reference implementation also contains choices of definitions.

### 2.3. MIMIC-IV Clinical Database Demo

- 100 patients, modules `hosp` and `icu`, the same schema as the full database. Open access on PhysioNet, no credentialing needed. Check the licence (Open Data Commons) before starting.
- Tables used: `hosp.labevents` (creatinine, itemid 50912: `charttime` → `observedAt`, `storetime` → `availableAt`), `icu.outputevents` (urine output; `availableAt := charttime`), `icu.procedureevents` (RRT), `hosp.prescriptions` (nephrotoxic drugs), `hosp.admissions`, `icu.icustays`, weights from `icu.chartevents`.
- Reference — the mimic-code `kdigo_*` concepts, run on DuckDB.
- Role — **cross-check only**. The model, frozen after step 4, is run without tuning. There is no threshold: discrepancies are classified (model error / data error / different definition / reference look-ahead).
- Limitation: diagnosis codes in MIMIC-IV have no time within the admission, so the clinician's documentation delay is not measured.

## 3. Method by step

Each step ends with an artifact and an acceptance criterion. The next step does not start without them.

| Step | What is done | Artifact | Acceptance criterion |
| --- | --- | --- | --- |
| **0. Manual model** ✅ | The sketch from document 02 is brought to a working file on three fictional patients with the same current creatinine of 2.0 mg/dL: (a) baseline 1.0 five days earlier, (b) CKD with an outpatient level of 1.9, (c) no history. Items ⚠1–⚠8 are checked | `probe/app-v2.bsl`, probes; protocol — document 04; results — document 02, Sec. 9 | **Done on 5 November.** (a) stage 2, `ratio` 2.0, grounds `baselineObservation`; (b) with `preAdmissionFirst` — stage 0, with `min7d` — "not assessable" (the outpatient value is older than 7 days); (c) "not assessable", `missing = baseline, prior48h`. KDIGO windows are expressible, T3 is not needed |
| **1. Data and replayer** ◐ | Generator, reference implementation (2 variants), replayer with a clock on the in-memory engine (T1, T2), domain validator (T4, rules 1–10), MIMIC demo adapter (T6) with a contract on row order and time format. The reference implementation receives the definition decisions from document 02, Sec. 9 (D10); the expert confirms them | Samples, reference stages, scripts | Manual check of 10 patients (times, units, gaps); no event is fed before its `availableAt` (`replayer/check-export.cjs`); the expert found 10 trajectories plausible and confirmed the D10 decisions; speed measurement on a 14-day admission. **Ready on 5 November:** replayer, export check, validator (`model/validate.cjs`), measurement on 14 days — 120 s. MIMIC demo adapter (`adapter/mimic_demo.py`): 255 admissions; run of all of them through model v2 — 60 min in 6 processes (median 15 s, 90th percentile 164 s, maximum 862 s), no rejected records and no "no future" violations, AKI cases in 113 (stages 1/2/3: 45/38/30), repeat episodes in 13. Comparison with the reference implementation — step 5. Reference implementation (`reference/`, separate session): both variants and mimic-code on DuckDB (agreement with the retrospective variant 90.2 %, kappa 0.87), 25 tests. Generator (`generator/`, separate session): 500 admissions + counterfactuals; the training set and the counterfactuals were accepted by the replayer with no rejections. **6 November:** after the expert's comments the generator regenerated all sets, and the MIMIC adapter moved to version 2 (257 admissions). All four synthetic sets (train 200, tune 100, test 200, counterfactuals 48) went through the replayer with no rejected records and no "no future" violations; the model's inferences on tune and test were not looked at. The MIMIC v2 stream was run through the model in full: 257 admissions, no rejections or violations, AKI cases in 114. **Waiting for:** the expert (10 trajectories, D10, adapter assumptions; brief — [07-expert-brief-step-1.md](07-expert-brief-step-1.md)). On 5 November preliminary answers were received (AI in the role of the expert): no implausible trajectories, D10 and the assumptions accepted with corrections. A clinician's sign-off is needed |
| **2. Model building** | On the training set the lead, the expert and the LLM build the model following the protocol (below) | Model v1, `RuleSource`, log | 100 % of rules have a source; the expert reads the model without explanations; the validator passes |
| **3. Tuning** | Run on the tuning set, analysis of discrepancies, targeted edits | v2…vN, edit log | Edits only in terms of the guideline or the expert's justification; no more than 10 iterations |
| **4. Freeze and run** | The model is frozen; the test set is fed by `availableAt`; oracle run; counterfactual variants | Graph export | The reference implementation and the generator truth are not fed; the "no future" check passes |
| **5. Cross-check on MIMIC demo** | Run of the frozen model on the 100 demo patients | Export, classification of discrepancies | Every discrepancy with mimic-code is assigned to one of the four classes |
| **6. Evaluation and demonstration** | Metrics G1–G7, analysis with the expert, chains in the UI (T8), report | Report, demo | The threshold is either reached, or the discrepancy is explained at the level of a rule |

**Building protocol (step 2).** The LLM receives the BSL specification, the canonical vocabulary (document 02, Sec. 3), the text of the KDIGO criteria, the rules of the domain validator and 10 examples written by the expert. The expert accepts, rejects or edits each proposed rule. An accepted rule gets a `RuleSource` with an `acceptedBy` act. The model is run on the training set. Discrepancies with the reference implementation are phrased as "on patient P condition C gave X, Y was expected" and are returned into the loop. The building LLM does not see patient histories — only the phrasings of discrepancies. This is not a licence requirement (the data are synthetic) but methodological hygiene: the model is built from knowledge about the disease.

**Tuning rules (step 3).** Three prohibitions: no edits that mention a specific patient; no edits without a source; no new concept without the expert's consent. The limit is 10 iterations. If the threshold is not reached, that is a result, not a reason to continue.

## 4. Metrics and threshold

The threshold is fixed in the protocol **before** the test run. The other quantities are measured and analysed without a threshold.

| Hypothesis | How it is computed | Reference | Threshold / expectation |
| --- | --- | --- | --- |
| G1 Assignment | Share of observations assigned to the same episode as in the reference; separately, "wrong case" and "outside a case" errors; number of episodes per admission | Prospective reference + generator truth (S6) | No threshold; every discrepancy analysed |
| G2 Stage and transition | Kappa of the maximum stage per admission (4 classes: none / 1 / 2 / 3); error of the time of the first transition, median and 90th percentile | Prospective reference, same `baselinePolicy` | **Threshold: kappa ≥ 0.9; median time error ≤ 1 h** (the tick step). On synthetic data with identical definitions the threshold is higher than the one planned for MIMIC (0.8 and 6 h) |
| G3 Dependence on history | Share of counterfactual runs where the inference changed and the reason is visible in `Cause` | The expert's expectation for each pair, recorded before the run | A change where, and only where, the expert expects it |
| G4 Two scales | `recognitionDelay` per case; difference from the oracle run | Direct computation | No threshold; the result is distributions |
| G5 Unknown ≠ negative | Share of "not assessable" with a reason; false "not assessable" when data are present; false "stage 0" when the baseline is absent | Generator truth (S4, S5, S10) | No false "not assessable" and no false "stage 0" |
| G6 Reproducibility | Number of iterations, rules, edits per iteration; share of rules with a source | Protocol | ≤ 10 iterations; 100 % of rules with a source |
| G7 Onset estimate | Lag of `onsetNotBefore` and `onsetAt` relative to the true onset; interval width | Generator truth | No threshold; a systematic lag set by the kinetics is expected |
| MIMIC demo cross-check | Kappa and time error relative to mimic-code; discrepancy classes | mimic-code `kdigo_stages` | No threshold; share of "model error" discrepancies and their analysis |

A separate result is the sensitivity to the baseline definition: a run of the test set with `baselinePolicy = preAdmissionFirst` and `withImputed` (Ss6). The reference implementation does not show this.

## 5. Resources

### 5.1. People

| Role | Tasks | Load |
| --- | --- | --- |
| **Lead / methodologist** | Decisions Ss1–Ss9, building the model with the LLM and the expert, protocol, analysis of discrepancies, report | ~40 % over 10 weeks (≈ 4 person-weeks) |
| **boldsea developer** | Replayer on the in-memory engine and export (T1, T2), loading the export onto the stand for display, the module for visualising `Cause` and grounds relations (T8), performance of case-level queries (T9). Step 0 is done; T3 and the listener agent are not needed in the PoC | Full time, weeks 2–7, then part time (≈ 6 person-weeks) |
| **Data developer** (Python) | Generator and its specification, KDIGO reference implementation (2 variants), MIMIC demo adapter, mimic-code on DuckDB, domain validator (T4), evaluation loop and metrics (T7) | Full time, weeks 1–3 and 7–10, part time 4–6 (≈ 7 person-weeks) |
| **Expert** (nephrologist or intensivist) | See below | 20–26 h for the project |

The expert's work in hours:

| Task | Hours |
| --- | --- |
| Consultation on decisions Ss2, Ss6, Ss7 (basis, baseline, boundaries) | 2 |
| 10 examples for building the model | 3 |
| Plausibility assessment of 10 generated trajectories | 1 |
| Accepting, rejecting, editing model rules (step 2) | 6 |
| Analysis of discrepancies during tuning (step 3) | 4 |
| Expectations for counterfactual pairs before the run | 2 |
| Analysis of discrepancies on the test set and MIMIC demo | 5 |
| Reading grounds chains for the demonstration | 2 |
| **Total** | **≈ 25** |

Forms of the expert's participation: co-authorship of a future publication, a clinician from an interested partner, or a consultant under contract. The first two are preferable: interest in the result, not in the hours.

### 5.2. Infrastructure and tools

| Resource | Purpose | Status |
| --- | --- | --- |
| In-memory `eventflow-core` engine (Node; `boldsea.loc` build) | Executing the model during runs: the actor is switched, the graph is fresh per patient | Available; used by the step 0 probes |
| boldsea stand (IDE and SPA UI) | Model validation, demonstration of chains from the export. Not suitable for runs: MCP does not write as `feed`/`clock` and does not reset the graph (T-149) | Available |
| LLM integration of the stand / Claude Code | Building the model following the protocol; a separate context for the generator | Available; budget a token limit for the project |
| Python 3.11+, numpy, pandas, DuckDB, scikit-learn (kappa) | Generator, reference implementation, replayer, metrics | Open source |
| MIMIC-IV Clinical Database Demo (PhysioNet) | Cross-check on real trajectories | Open access; check the licence |
| mimic-code repository (`kdigo_*` concepts) | Reference for the demo | Open |
| Text of the KDIGO Clinical Practice Guideline for AKI (2012) | Source of rules | Openly published |
| Project Git repository | Model, generator, scripts, protocol | To be created (`boldsea.disease`) |

Compute costs are small: 500 synthetic and 100 demo admissions, one per graph. According to the step 0 measurement, an admission of 4–10 days with hourly urine output takes 10–50 s, the whole set about an hour on 8 processes. The main cost item is labour; LLM costs are negligible against it.

### 5.3. What is not required

Not needed: PhysioNet credentialing, a DUA for the full database, changes to any medical system, ethics approval (there are no real patient data except the open de-identified demo data), regulatory status.

## 6. Schedule

| Weeks | Step | Output | Gate |
| --- | --- | --- | --- |
| 1 | 0: manual model on three patients; check of ⚠1–⚠8; draft of the generator specification; download of MIMIC demo | Model v2, ⚠ protocol (document 04), decisions Ss1–Ss9 recorded | **V0 passed on 5 November:** three inferences (a)–(c) obtained with grounds; fallbacks chosen (explicit grounds relations, freezing of urine output, in-memory engine) |
| 2–3 | 1: generator, reference implementation, replayer with clock, validator; demo adapter (start) | Samples of 500 + counterfactuals, reference stages | **V1:** 10 patients checked manually; "no future" confirmed |
| 3–5 | 2: model building (expert + LLM) | Model v1 with sources | **V2:** 100 % of rules with a source; the expert reads it without explanations |
| 5–6 | 3: tuning (≤ 10 iterations); in parallel T8 (visualisation of `Cause`) | Model vN, log | The G2 threshold is recorded in the protocol before step 4 |
| 7 | 4: freeze, test, oracle and counterfactual runs | Exports | **V3:** run checks passed |
| 8 | 5: cross-check on MIMIC demo | Classification of discrepancies | — |
| 9–10 | 6: metrics, analysis with the expert, chain demo, report | Report, demo, building protocol | Outcome: decision on the next stage |

Total 10 weeks. Reserve — up to 3 weeks. T3 was not needed, so the reserve goes to the expert's availability and to the speed of case-level queries, if long admissions turn out to be slow.

## 7. Risks and fallbacks

| Risk | Sign | Fallback |
| --- | --- | --- |
| ~~Queries and `Map` do not get into `Cause` (⚠1)~~ | Step 0: they do, but everything read gets in | Used: explicit grounds relations in model v2 |
| ~~Case birth via `DataType: BSL` does not work or duplicates (⚠2, ⚠3)~~ | Step 0: works, no duplicates; the actor of the header is the initiator | Accepted for the PoC; the `akimodel` listener agent — after the PoC |
| KDIGO windows are slow on long admissions (⚠7) | Step 0: 113 s → 8.5 s for 96 h after the freeze. Step 1: 14 days — 120 s; 500 admissions in 8 processes — about an hour. Long MIMIC ICU stays (30+ days) — minutes per patient | Acceptable for the PoC. Speed-up — Pp2 of document 05; a fallback without the engine — aggregate urine output in the adapter to 6-hour sums |
| Model and reference definitions diverge (D10) | Discrepancies at step 3 come down to definitions | The D10 decisions were passed to the reference implementation before step 1 and confirmed by the expert |
| The model reconstructs the generator | Implausibly high agreement with few edits; rules that resemble generator parameters | Firewall; cross-check on MIMIC demo; if suspected — a second generator with different kinetics |
| The expert is unavailable in the weeks needed | Step 2 stalls | Start with rules taken directly from the KDIGO text; the expert confirms them in a batch |
| The kappa threshold is not reached | Step 6 | Do not continue tuning; analyse discrepancies by rule. A report on the causes is also a result, testing targeted correctability |
| The model turns into a set of patches | Rules grow faster than iterations | Ban on per-patient edits; rollback to the previous version |
| MIMIC demo has few AKI cases or lacks data | Step 5 | The demo stays a qualitative cross-check; the full database — next stage |

## 8. Technical debt: where it is closed

| Item | Content | Step |
| --- | --- | --- |
| T1 | Clock: tick events on the availability scale | Checked at 0; 1 (replayer) |
| T2 | Replayer: `commit()` by `availableAt` | 1 |
| T3 | Temporal queries over series | Not needed: windows are expressed via `DateDiff` (step 0) |
| T4 | Domain validator | 1 — ready: `model/validate.cjs`, rules 1–10 and loading into the engine |
| T5 | `RuleSource` | 0 (form), 2 (content) |
| T6 | Adapter (synthetic data, MIMIC demo) | 1 |
| T7 | Evaluation loop and metrics | 1 (skeleton), 6 |
| T8 | Visualisation of `Cause` in the SPA UI | 5–6 |
| T9 | Per-patient isolation, performance | 0 (measurement, freezing of urine output), 1 (14 days — 120 s), 4 |
| T10 | Materialisation of absence (`recRepeatScr`, `resolvedAt` by clock) | Checked at 0 |

## 9. First week: checklist

- [ ] Assign roles; agree on the expert's participation and its form (co-author / partner / contract)
- [ ] Create the repository: `model/`, `generator/`, `replayer/`, `reference/`, `eval/`, `protocol/`
- [x] Bring the sketch to a working model (`probe/app-v2.bsl`) and run it in the in-memory engine
- [x] Assemble the three step 0 patients by hand and run them with the clock (`probe/step0.cjs`)
- [x] Go through the ⚠1–⚠8 table, record the result and the chosen fallbacks (documents 04 and 02, Sec. 9)
- [x] Move the model to `model/aki-course.bsl`; replayer skeleton — `replayer/replay.cjs` (oracle mode, `--set`, parallel launch, export linked to records)
- [ ] Record decisions Ss1–Ss9 and D10 in the protocol; agree D10 with the expert
- [x] Specification and generator (separate context, `generator/SPEC.md`)
- [x] Download MIMIC-IV demo (ODbL 1.0; checksums matched); `storetime` is present for all creatinine values
- [x] mimic-code reference on the raw demo tables (DuckDB)

## 10. After the PoC

- **Positive result:** an application for full MIMIC-IV access (CITI + DUA, 1–2 weeks) and a repeat of steps 4–6 on thousands of admissions. First check which LLM configurations the DUA allows. In parallel — search for a partner with an openEHR or FHIR export; the demonstration is the PoC's result. Publication is possible only after that stage.
- **Negative result:** a report on the causes at the level of rules and language — what could not be expressed, what could not be reproduced, and why. This is a direct input for the development of the core (T3, T8) and for revising decisions Ss1–Ss7.
