# Stage 2 plan

*Translated from the Russian original, which is not published in this repository.*

*A case that shows what competitors do not do or do at high cost: sepsis (Sepsis-3) next to the AKI model on shared MIMIC demo observations — claims, work items, order and fallbacks*

Revision 1 · 19 November 2026 · to [12-stage-1-claims.md](12-stage-1-claims.md), [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md), [11-expert-review-and-development-proposals.md](11-expert-review-and-development-proposals.md), [01-concept.md](01-concept.md)

---

## 1. Frame

Stage 1 confirmed the mechanism on one model (document 12). But the AKI stage is a deterministic function of time series, and any SQL computes it. Repeating what competitors already achieve is not enough (document 11, items 3.1, 3.3).

The goal of stage 2 is a case where the course model gives what an ordinary implementation does not give, or gives only at high cost. This case is taken through to a demonstration.

The order is the same as in stage 1:
1. claims with criteria;
2. checks by scripts;
3. results;
4. demonstration — only of what is confirmed.

Clinical accuracy is not part of the goal. The reference implementation is mimic-code, not the truth.

## 2. Choice of case

**Criterion.** The case must test properties that stage 1 did not touch (document 12, Sec. 3), and on each of them give a comparison with a baseline implementation:

- several models over the same observations;
- competing explanations;
- confirmation by the future;
- revision by real availability times.

**MIMIC demo data** (counted on 19 November from the source tables; the definitions are rough, for estimating volume):

| Candidate | What it tests | Material in demo | Conclusion |
| --- | --- | --- | --- |
| **Sepsis (Sepsis-3)** | Two models on shared observations (renal SOFA — the same creatinine and urine output), a suspected-infection window on both sides (confirmation by the future), late culture results, baseline SOFA as "unknown", a competing explanation of organ dysfunction | 142 admissions with suspected infection (antibiotic + culture in the window), 84 of them with ICU. 67 of the 84 have AKI ≥ 1 by mimic-code. A positive culture result is available after 46 / 84 / 145 h (p10 / median / p90 from sampling) | **Chosen** |
| Perioperative AKI (VitalDB) | G7 on real data | A different database | The same model on different data — competitors can do this |
| HIT | Dependence on history, competing causes | ≈ 10 admissions with a platelet drop ≥ 50 % on day 5–10 of heparin; anti-PF4 — in 1 | Too few and without confirmation |
| DILI | Diagnosis by course, several suspect drugs | 19 admissions with ALT > 120 | Closest to the concept, but attribution to a drug is a clinical model, not a mechanism. A stage 3 candidate |
| Delirium | "Not assessable" for a clinical reason (RASS) | chartevents | One new property |

**Why sepsis next to AKI and not instead of it.** The main new check is plurality: one observation serves as grounds for inferences of two models. This check is possible only with two models on the same data.

The AKI model is already checked, and its fingerprint exists (`eval/fingerprints/v2.5-7ebc63a9.json`). So the non-interference criterion ("AKI did not change from the neighbourhood") is checked mechanically.

**What exactly is hard for competitors** — the comparison (K8) is built on these points:

| Property | Ordinary implementation (mimic-code `sepsis3`, SQL; Python) | Course model |
| --- | --- | --- |
| What was known at time *t* | The query is retrospective: the suspicion window looks 72 h ahead. An answer "as of *t*" needs a rerun on a view for each moment, or a bitemporal schema | The history of inferences is graph events; the view at *t* is a filter by recording time, without recomputation |
| Revision by a late result | Recomputation of the whole query; the earlier answer is lost unless it was saved explicitly | A new event; the earlier one stays in the history (Z2) |
| Grounds of an inference | None; reconstructed by reading the SQL by hand | `Cause` and grounds relations (Z4, with known gaps) |
| One observation — two models | Two independent queries; the link between the inferences is not represented | Both inferences refer to the same observation event; the sepsis model can read the AKI model's inferences |
| Competing explanation | Not represented: SOFA ≥ 2 is counted without regard to cause | The alternative is an inference with grounds (a reference to the open AKI case) |
| Baseline SOFA unknown | 0 is substituted | "Unknown" with what is missing stated (Z5) |

## 3. Stage 2 claims

Numbering K1–K9 — by analogy with Z1–Z10 of document 12. The criteria are fixed before the first run of the sepsis model.

| No. | Claim | Criterion |
| --- | --- | --- |
| K1 | **Plurality: two models on one graph.** AKI and sepsis execute over one stream and in one graph; observation events are shared | AKI inferences next to sepsis match a run of AKI alone by fingerprint: `final 0, history 0` on `bench/` and MIMIC demo. No observation event is duplicated. Fallback — two engines on one graph (Sec. 7) |
| K2 | **One observation — grounds for inferences of two models.** Creatinine and urine output enter the `Cause` closure both of the AKI stage and of the renal SOFA component | Every sepsis case with renal component ≥ 1 has at least one observation shared with the closure of the AKI case of the same patient. A script checks this using the profiles of both models |
| K3 | **Confirmation by the future.** Suspected infection requires an "antibiotic — culture" pair in a 24 h / 72 h window. The suspicion time and sepsis onset are assigned retroactively when the second element of the pair arrives | The model's suspicion time matches mimic-code `suspicion_of_infection` (differences analysed by class). The recognition moment (`recognizedAt`) ≥ the time of the second element of the pair. The clinical suspicion time does not depend on the feed order (oracle run, as Z7) |
| K4 | **The as-of-*t* view** ("what was known at time *t*") is taken from one run, without recomputation | A script slicing by event recording time gives, for any *t*, the same set of current inferences as a run of the stream cut at `availableAt ≤ t`. Checked on 10 random *t* for each of 20 patients: 0 differences |
| K5 | **Revision by real availability times.** Culture and lab results are fed at their availability time in MIMIC (`storetime`) | 0 feeds before availability. For each case, the contribution of result delay to the recognition moment is measured (G4 on real data, not on synthetic data) |
| K6 | **"Unknown" ≠ "negative" for SOFA.** Baseline SOFA before suspicion and unmeasured components (no blood gases, GCS under sedation) | Each SOFA component has a value, "not assessable" or "assumed 0" with its grounds stated. The number of cases where the sepsis inference depends on the assumption "baseline = 0" is counted and distinguishes the model from mimic-code |
| K7 | **Competing explanation.** A rise in the renal component with an AKI case opened before the suspected infection is an inference with two hypotheses: infection or the earlier-started AKI | For each such case, both hypotheses are events with grounds, and neither erases the other. This is an extension of the Sepsis-3 definition; it is marked as a model assumption, not a clinical rule |
| K8 | **Comparison with a baseline implementation** (debt Aa5). The baseline implementation is the same definitions in Python over the same stream, with explicit provenance | Agreement on sepsis per admission with mimic-code and with the baseline implementation. Effort accounting: hours and lines of code to add to the baseline implementation the views at *t* (K4), revision (K5), grounds and a second model (K1–K2) — against the same work in BSL. Differences among the three implementations analysed by grounds |
| K9 | **Traceability on the second model and the Z4 log.** `eval/structure.cjs --profile eval/profiles/sepsis.cjs` on each set | 0 violations outside the three classes of the log (document 13, Sec. 2). The log is kept and gives material for the decision on Ye1 / Ye2 |

**Speed** is not a claim but a condition: a MIMIC demo run with two models fits in an hour on 8 processes. If not — the profile and the reserves Ss1–Ss2 of document 13.

## 4. Data, reference implementations, firewall

**Data — MIMIC demo v2 only** (100 patients, 257 admissions, 128 with ICU). No synthetic generator is built for sepsis: it is expensive, and the most valuable material of the stage is the real availability times (K5).

Counterfactual variants are made by editing the MIMIC stream, like the generator's `remove` / `shift` / `add` ops, without a disease model:
- remove a culture;
- shift an antibiotic beyond the window boundary;
- delay a result.

**Adapter extension** (`adapter/mimic_demo.py`) — new records, each with `observedAt` and `availableAt`:
- antibiotics (`prescriptions` / `emar`);
- cultures (`microbiologyevents`: sampling — `charttime`, result — `storetime`; 6 % of records have a date only);
- platelets, bilirubin;
- MAP and vasopressors (`inputevents`);
- GCS;
- PaO₂ / FiO₂ and mechanical ventilation.

The set repeats the inputs of mimic-code `sofa`.

**Reference implementations:**
- mimic-code `suspicion_of_infection`, `sofa`, `sepsis3` in `reference/mimic_code/build.py` (it already has `kdigo_*` and loading of demo into DuckDB; their dependencies are needed — `antibiotic`, `bg`, `gcs`, `vitalsign`, `ventilation`, `chemistry`, `complete_blood_count`, `enzyme`, `urine_output_rate`, vasopressors; check the set against `concepts_duckdb` of the same commit `303d26c`);
- a baseline implementation in Python (K8) — retrospective and prospective variants, like `reference/` for AKI.

**Firewall.** The model is built from Singer 2016 / Seymour 2016 and the text of the definitions, not from the mimic-code SQL. The LLM knows mimic-code, and the firewall does not protect against that (document 11, item 3.5). For the goal of the stage (the mechanism) this is acceptable: agreement with mimic-code is a guard against self-deception, not a result.

## 5. Work items

| No. | Work item | Done when | Estimate |
| --- | --- | --- | --- |
| R0 ✓ | **Plurality probe.** A second stub model is added to the engine with AKI model v2.5; it reads the same creatinine observations and writes its own inference | The AKI fingerprint did not change (`fingerprint.cjs check`). The second model's inference refers in `Cause` to the same observation events. The two models do not conflict over `Domain` / permissions. If not — the fallback (Sec. 7) before the other work items | A day |
| R1 ✓ | Adapter: the records of Sec. 4; MIMIC stream v3 | `check-export` without violations on a run of AKI alone; the AKI fingerprint did not change (the new records do not interfere with it) | 1–2 days |
| R2 ✓ | Reference implementations: mimic-code `sepsis3` in DuckDB; a baseline implementation in Python with an effort log | CSV per admission: suspicion, SOFA by component, sepsis, times | 2–3 days |
| R3 ✓ | Sepsis model v1 in BSL and the profile `eval/profiles/sepsis.cjs`; validator rules for the new model | Validator without errors; demo run without rejections and "future" | 3–5 days |
| R4 ✓ | Check scripts for K1–K9: `structure` with the new profile; new ones — view at *t* (K4), shared grounds of two models (K2), comparison with the reference implementations (K3, K8), counterfactuals on stream edits | All scripts work on demo; results — in the document "Stage 2 claims" | 3–4 days |
| R5 ✓ | Results: analysis, the Z4 log, decision on Ye1 / Ye2 if there is enough material | Stage 2 results document | A day |
| R6 ✓ | Demonstration of what is confirmed: export of the chain "inference → records → rule" (Aa1), 2–3 admissions where one observation works for AKI and sepsis and a late culture revises an inference; comparison with SQL on the same admissions | Scenario and materials; the stand (Aa2) — if updated by then | 2–3 days |

**Order:** R0 → (R1 ‖ R2) → R3 → R4 → R5 → R6.

### R0 result (19 November): plurality in one engine works

The second stub model is `probe/plural/renal-probe.bsl`. Run — `node probe/plural/run.cjs` on three `bench/` sets (21 patients). How it is built:
- loaded as a separate package (`replay.cjs --with`), the AKI model is not edited;
- its own trigger `Model ProbeTrigger` gives birth to its case `RenalProbeCase` — the same way as `openCase` in AKI;
- the case reads the same creatinine observations: `renalEvidence`, `MaxBy` → `renalScore`, the renal SOFA component;
- it also reads an inference of the AKI model: `akiCase` — the patient's first `AKICase`.

| Check | Result |
| --- | --- |
| Non-interference: AKI model events against the fingerprint `v2.5-eng7ebc` (without the second model's events, `fingerprint.cjs --ignore-models`) | `final 0, history 0` on `mimic-s`, `train-s`, `mimic-long`; the same number of AKI model events. The output of `eval/structure.cjs` for AKI is the same, apart from the second model's new events |
| Rejections, "future", duplicate individuals | 0 |
| A second-model case is born for each patient with a trigger | 21 of 21 |
| One observation — evidence for both models | In 15 of 21 cases `renalEvidence` intersects `creatinineEvidence` of the AKI case; in 11 the second model's worst observation is evidence of the AKI case |
| The `Cause` of the second model's inference reaches the feed record of the shared observation | 10 of 21 directly. The remaining 11 are class 3 of the Z4 log: the `MaxBy` choice changed but `renalScore` did not, and `Cause` points to the earlier observation (Ye2) |
| Reading the inferences of another model | The `Cause` of `akiCase` contains AKI model events (the case's `onsetAt`) in 18 cases — for all patients with an AKI case |
| Z4 log on the second model | New class 2 entries: `akiBeforeProbe = false` with an empty `Cause` (20 on `mimic-s` and `train-s`). Computed before the AKI case appeared; when the case appeared, the value did not change |

Conclusions:
- **The fallback (two engines on one graph) is not needed.** Permissions, `Domain` and the cascade of the two models do not conflict: both use a shared vocabulary (`patient`, the `Observation` / `Intervention` concepts) and do not write to each other's properties.
- **A design restriction.** The second model does not add properties to an individual of another model: the creatinine observation belongs to `Model Creatinine`. So one observation serves as grounds for two models through their relations (`creatinineEvidence`, `renalEvidence`), not through properties of the observation itself. This matches the concept (01, Sec. 3.4): an observation is not moved inside a case but linked to it. The second model needs its own birth from its own records (for sepsis — antibiotic and culture, R1).
- **A new model immediately gives material for the Z4 log** (classes 2 and 3). Traceability gaps are a property of the mechanism, not of the AKI model.
- The gate after R0 is passed. The stub did not test the competing explanation: its trigger is on admission, so `akiBeforeProbe` is false for everyone. This is checked in K7.
- Engine: `boldsea.loc` `482d896c`. It differs from `7ebc63a9` only in documentation; the `dist` build is the same, from 16 November.

### R1 result (19 November): MIMIC stream v3

The adapter got a `--scope all` mode (`adapter/mimic_demo.py`, version 3). Without it, it writes stream v2 byte for byte, as before. New records (adapter README, section "Version 3"):
- ICU stays;
- antibiotics;
- cultures: sampling and result by the real storage time;
- platelets, bilirubin, PaO2, FiO2, MAP;
- GCS by component;
- vasopressors, mechanical ventilation.

The BSL models of these records are `model/sepsis-records.bsl`; this is a record layer without inferences, loaded next to AKI via `--with`. The replayer knows the new package fields: `specimen`, `route`, `unit`, `flag`, `result`, `organism`, `resultAt`.

| Check | Result |
| --- | --- |
| Stream v2 from the new adapter | Matches `data/mimic-iv-demo/stream/` byte for byte (`stream.jsonl`, `index.csv`) |
| Stream v3 filtered by the AKI models | Matches v2 line by line (19 623 records) |
| Volume of v3 | 57 054 records, 37 431 of them new; `id` conflicts 0; records with `availableAt` earlier than observation or start 0 |
| Run of v3 (AKI + record layer) on all 257 admissions | Rejections 0, "future" 0 (`check-export`) |
| Non-interference: AKI on v3 against AKI on v2 (`fingerprint.cjs --ignore-models` over the sepsis record models) | `final 0, history 0` for all 257, AKI model events 280 180 in both. The clock-dependent inferences (`recognizedAt`, recommendations) also matched: the extra ticks from the new records did not shift them |
| Time, 8 processes | v2: 288 s, median 1.1 s, maximum 95 s per admission. v3: 494 s (×1.7 just from feeding 37 thousand records), median 2.1 s, maximum 154 s |

The AKI fingerprint on the full MIMIC demo (stream v2, model v2.5, current engine) is `eval/fingerprints/mimic-demo-v2.5-7ebc63a9.json`; this is the non-interference reference for R3. The full run time is the control figure Ss5 of document 13: 288 s against 86 min on 6 November.

What was not done in R1 and was closed in R2 (below): checking the record set against the mimic-code sources, the source for mechanical ventilation. Culture result: mimic-code does not use the result time at all (only the growth flag), so the interim reports (Gram stain, preliminary growth) remain our extension for K5 and are not checked against the reference implementation.

### R2 result (19 November): mimic-code reference implementation and the baseline implementation

**mimic-code reference implementation.** The concepts `sepsis3`, `suspicion_of_infection`, `sofa` and their 17 dependencies were downloaded from commit `303d26c623` (the same as for `kdigo_*`) and added to `reference/mimic_code/build.py`.
- The AKI export after the rebuild is the same byte for byte.
- By mimic-code, Sepsis-3 is present in 55 of the 257 admissions of the stream (60 stays). Suspicion is present in 137 admissions, 83 of them with ICU.
- Export: `reference/mimic_code/out/sepsis_by_hadm.csv`, `sepsis3.csv`, `sofa.csv`, `suspicion_of_infection.csv`.

**Check of the stream v3 records** (`reference/mimic_code/records.py`, the table is in the README of the mimic-code reference implementation):
- antibiotics, cultures, SOFA vasopressors, MAP and GCS matched the mimic-code inputs fully;
- labs differ only on emergency department records without `hadm_id`: they are in the stream, mimic `sofa` does not see them;
- mechanical ventilation by procedures matched mimic ventilation in 53 admissions and differs in 4 (4186 shared hours of 4265 in mimic). The source was kept as it was: a procedure is a record with a start and an end, while the mimic status is an inference from ventilator settings.

Found and fixed in the adapter:
- the antibiotic list brought in line with mimic-code (it was 1812 records, now 1754);
- `CANCELLED` is no longer counted as growth (it was 10 cultures);
- FiO₂ and MAP limited to valid ranges;
- vasopressor rate is no longer rounded: 0.100003 → 0.1 changed the score at the "> 0.1" threshold;
- `stay_id` added to `sourceRef` for vasopressors and mechanical ventilation: an infusion is sometimes started before `intime`.

Stream v3 is now 56 973 records; stream v2 is still the same byte for byte. Run of the final v3 with the AKI model and the record layer on 257 admissions: rejections 0, "future" 0 (`check-export`). Non-interference against the AKI fingerprint: `final 0, history 0`, model events 280 180 in both. Time — 513 s in 8 processes.

**Baseline implementation** (`reference/sepsis/`, README and the effort log `EFFORT.md`): Sepsis-3 in Python over the stream following the mimic-code conventions. Each component and inference has grounds — record ids. There is a prospective mode: recomputing the as-of-*t* view at each moment data arrives.

| Check against mimic-code | As is | Data aligned to mimic (`--align`) |
| --- | --- | --- |
| Suspicion per antibiotic | 876 of 877 | 876 of 877 |
| Stays with sepsis: baseline / mimic / shared | 61 / 60 / 60 | 60 / 60 / 60 |
| Suspicion time; `sofa_time`; score | 60; 47; 51 of 60 | 60; 60; 60 of 60 |
| `sofa_24hours` by hour | 95.3 % | 98.3 % (the rest — hourly urine output against raw rows) |

The differences without alignment come from the data, not from the rules. Classes:
- `grid:first_heart_rate` — the mimic hour grid from the first heart rate;
- `lab:no_hadm` — emergency department labs; three early `sofa_time` values were traced to them by their grounds;
- `vent:procedures` — the source for mechanical ventilation;
- `uo:hourly_vs_raw` — hourly urine output.

This is the answer for K3 and K8 at the level of the reference implementation: the BSL model is compared with the baseline implementation on the same records, and with mimic-code — through the known classes.

Prospectively — groundwork for K3 and K5:
- 61 cases of 61 recognized, each not earlier than the second element of the "antibiotic — culture" pair;
- delay after `sofa_time`: median 3 h, maximum 85 h;
- in one case a late lab revised `sofa_time` one hour earlier.

The view by recomputation costs 56 s against 1 s for the retrospective pass. A view from one run in Python would require storing the course of each inference (`EFFORT.md`, last section).

What matters for the model (R3) and the claims:
- **K6.** mimic-code takes baseline SOFA and each component without data for 24 h as 0, and the GCS of an intubated patient as 15. These are three "unknown = normal" assumptions on which the model must differ. The number of sepsis inferences that depend on them is counted in R4.
- **K3.** mimic-code does not use the culture result time; suspicion in it is symmetric in time ("culture before" or "culture after"). Only the suspicion time is assigned retroactively in it, and the recognition moment is not defined at all.
- **Firewall.** The baseline implementation was written from the mimic-code SQL — this is the reference side. The BSL model is written from the text of the definitions (Sec. 4); `reference/sepsis/` is not read while writing it.

### R3 result (19 November): sepsis model v1

**Files.**
- `model/sepsis.bsl` (439 lines) — the model;
- `model/sepsis-init.bsl` — parameters;
- `eval/profiles/sepsis.cjs` — the profile;
- `eval/sepsis-reference.cjs` — a preliminary check against the baseline implementation.

Loaded as a third package on top of AKI and the record layer:

```bash
node replayer/replay.cjs --stream data/mimic-iv-demo/stream-v3/stream.jsonl --with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl --jobs 8 --out out/r3/v1
```

The model is written from Singer 2016, Seymour 2016 and the SOFA table. The mimic-code code and `reference/sepsis/` were not read for it. Design:
- **Observation scores** — inferences on the records themselves: platelets, bilirubin, PaO₂/FiO₂ (FiO₂ — the last record within 4 h before the gas; scores 3–4 only with invasive mechanical ventilation at the time of the gas), GCS total, vasopressors.
- **Suspicion** — inferences on the antibiotic record, like `stageScr` on creatinine in AKI. The pair is a culture within 72 h before the antibiotic or within 24 h after. The suspicion time is the earlier element of the pair, assigned retroactively. The recognition moment `suspicionRecognizedAt` is the clock at the time of the inference.
- **SOFA** — the worst observation of each component in the window [suspicion − 48 h, + 24 h], through a grounds relation (`worstPlatelets` etc.). The renal component takes the creatinine records shared with AKI and the AKI model's `uo24h` (ml/kg/h × weight × 24).
- **Baseline score** — the best score before the window within 30 days, also through a grounds relation.
- **The `SepsisCase` case** is born by the package from the first antibiotic with `sepsisStatus = met`. The onset is the earliest such suspicion; it is revised if an earlier suspicion meets the criterion later.
- **Let** — 10 recurring windows and filters of the antibiotic record.

Model assumptions [S1]–[S5] are listed in the model header. Three of them distinguish the model from the mimic-code conventions (K6):
- a baseline score without data is a marked assumption (`baselineAssumed`, `dependsOnAssumedBaseline`), not a silent 0;
- a component without data is "not assessable" (`sofaUnknown`); no "no sepsis" inference is made in that case (`notAssessable`);
- the GCS of an intubated patient is not assessed, rather than being 15.

**Checks.**

| Check | Result |
| --- | --- |
| Validator (`model/validate.cjs --with …`, merged models of the three files) | Errors 0. Warnings 122 — all under rule 3 "no `RuleSource`", as in AKI (M4). The SOFA table literals (57) are marked `# [SOFA]` and are not counted as parameters |
| MIMIC demo run, 257 admissions | Rejections 0, "future" 0 (`check-export`) |
| K1. Non-interference: AKI next to sepsis against the AKI fingerprint (without events of the record and sepsis models) | `final 0, history 0`, AKI model events 280 180 in both — on the new engine `b36a4751` (with Let) |
| AKI regression on the new engine (`bench/`, three sets) | `final 0, history 0`; 4 more events — the system definitions of Let |
| Time | 1309 s in 8 processes (without the sepsis model — 513 s). Median 5.4 s, maximum 490 s (a 14-day admission). The condition "an hour on 8 processes" is met |
| `eval/structure.cjs --profile eval/profiles/sepsis.cjs` | 87 cases; violations — only class 1 of the Z4 log (case birth: grounds in `Condition`, 87 of 87, as in AKI) |

**The Z4 log on the second model** (K9, document 13, Sec. 2):

| Class | How many | What |
| --- | --- | --- |
| 1. Grounds in `Condition` | 87 | Birth of the sepsis case, as in AKI |
| 2. Inference from absence | 31 in the sepsis model | `ventilated = 0` (no mechanical ventilation at the time of the gas) — 252 events in the history, `renalDelta = 0` without renal data, `sofaUnknown` |
| 3. Grounds changed while the value did not (Ye2) | 166 | The worst observation changed, but the score is the same: `sofaCoag ← worstPlatelets` 111, `sofaLiver ← worstBilirubin` 21, `pfRatio ← fio2Observation` 18, etc. |

Class 3 occurs more often in sepsis than in AKI. The worst observation in the window often changes to another with the same score, and then the `Cause` of the score points to the earlier observation. For the decision on Ye1 / Ye2 this is a second source of material.

**Preliminary check against the baseline implementation** (`eval/sepsis-reference.cjs`; analysis — R4):

| | Result |
| --- | --- |
| Suspicion per antibiotic | Pair on both sides — 770, model only — 0, baseline only — 1 (a culture with a date only). The time matched in 726. The other 44 are cultures with a date only: the model takes the earliest by time (start of the day), the baseline compares by day and prefers a culture with an exact time |
| Sepsis per admission | On both sides — 56, baseline only — 0, model only — 31. All 31 are with suspicion outside the ICU: following the mimic-code convention, the baseline assesses only antibiotics started in the ICU |
| Sepsis onset | Matched in 48 of 56. In the other 8 the model's is earlier: in 4 — a culture with a date only, in 4 — an earlier suspicion outside the ICU |

**K6 — first figure.** Of 87 cases, 79 rest on the "baseline zero" assumption: the rise over components with a measured baseline score is less than 2. The baseline score is most often taken as 0 for circulation (316 suspicions), respiration (215) and kidneys (191). All six components in the window are assessable in only 91 suspicions of 770, and all 91 have a rise ≥ 2. So the model never makes a "no sepsis" inference: where the rise is < 2, there is always a non-assessable component (`notAssessable`, 268). mimic-code would give "no" here.

**K7 — first figure.** In 5 cases an AKI case started before the SOFA window — the second explanation (`renalAlternative`). The renal component rose in 2 of them, and in both sepsis remains even without the kidneys (`sepsisWithoutRenal = true`). Both hypotheses are events with grounds. There is no case on demo where sepsis rests only on the kidneys with an earlier-started AKI.

Defects found in R3:
- baseline scores via `MinOf` without a grounds relation — found by the validator;
- comparing a string with a missing `flag` in 3VL gave U — the GCS total was never computed; found by the structural check.

Details — in `reference/sepsis/EFFORT.md`, section "The same work in BSL".

### R4 result (19 November): claims K1–K9 checked

All nine claims are confirmed on MIMIC demo; the gates before the demonstration (K1, K3, K4, K8) are passed. Criteria, scripts, runs and results — [15-stage-2-claims.md](15-stage-2-claims.md).

New in the tooling:
- the replayer writes the revocation moment of an event (`deletedAt`) to the export and can run a stream cut at *t* (`--cuts`);
- the scripts `eval/plural.cjs` (K1, K2), `eval/slice.cjs` (K4), `eval/sepsis-delay.cjs` (K5), `eval/sepsis-unknown.cjs` (K6, K7), `eval/sepsis-variants.cjs` (counterfactuals on stream edits);
- `eval/sepsis-reference.cjs` compares the model, the baseline and mimic-code and assigns a class to each difference;
- `eval/counterfactual.cjs` traces differences when the value of a transition is a time.

Findings for R5: on real data, AKI onset by urine output depends on the availability of weight (oracle, 3 admissions); the choice of grounds on ties in `MinBy` / `MaxBy` depends on the feed order.

### R5 result (20 November): results and the decision on Ye1 / Ye2

Document [16-stage-2-results.md](16-stage-2-results.md). The decision on the traceability gap was taken on the material of two models and a probe of workarounds (`probe/journal/`):
- **class 1** (`Condition`) — in the model: a check on another rule's inference is moved into `SetValue`; the probe closed the class completely with `final 0, history 0` (M6);
- **class 2** (absence) — the question to the engine is narrowed to reads outside the candidates (Ye1b); the workaround in the model is formal and was not accepted;
- **class 3** (Ye2) — a rule for reading `Cause` by property in the chain export (Aa1), without changing the engine.

### R6 result (20 November): demonstration

Document [19-demonstration.md](19-demonstration.md): six scenes on three admissions of one run (AKI v2.6 + sepsis v1.1) and a comparison with SQL on the same admissions. The materials are rebuilt with the command `sh demo/make.sh`.
- **Aa1:** `eval/chain.cjs` exports the chain "inference → records → rule" with the three reading rules of document 16, Sec. 4; view `--at`, reverse walk `--uses`, birth `$birth`, machine view `--json`;
- **scenes:** one record — two models (K2), confirmation by the future with counterfactuals (K3, K5), the as-of-*t* view (K4), "unknown" ≠ "no" (K6), two hypotheses (K7), comparison with SQL (K8);
- **difference from the plan:** "a late culture revises an inference" does not occur on demo. A late culture completes the pair, and the suspicion time is assigned retroactively: this is what is shown;
- **not done:** Aa2 (the stand was not updated). Ye4 does not hinder the demonstration: birth is traced by the `Cause` of the header.

**Gates:**
- after R0: plurality in one engine works, otherwise switch to the fallback;
- after R4: K1, K3, K4, K8 confirmed, otherwise the demonstration is postponed.

## 6. Debts of document 13 in stage 2

| Debt | When |
| --- | --- |
| M1 (`Immutable` blocks revision) | Before R0: the AKI model becomes a neighbour and the non-interference reference. A fix with a new fingerprint |
| M2 (`uoFrozen` as a horizon) | Optional; affects only AKI |
| Ye5 (warning about a silent strict miss) | Needed for R3: the sepsis model is written by an LLM, and a silent miss is more likely there |
| Ye1 / Ye2 (grounds of conditions and of empty collections, unchanged value) | Refusal log K9; decision — in R5 or later |
| Ye4 (header actor) | For the demonstration (R6), via T-381 |
| Aa1, Aa2 | In R6 |
| Aa5 | This is K8 |
| Ss1–Ss2 (speed) | Only if a run with two models does not fit in an hour |

## 7. Risks and fallbacks

| Risk | Fallback |
| --- | --- |
| Two models in one engine interfere with each other (permissions, `Domain`, subscriptions, cascade) | Two engines on one graph. The second reads the first's observation events as an external stream; K1 is checked the same way — by the AKI fingerprint |
| The sepsis model reads AKI inferences, and the AKI execution order changes | Reading in one direction only (sepsis → AKI); check by the AKI fingerprint |
| The suspicion window 72 h back requires the property "sampling → antibiotic later" — confirmation by the future, which BSL expresses only through revision | This is exactly the subject of K3: the "suspicion" inference appears at the moment of the second element of the pair, and its clinical time is assigned retroactively. If it cannot be expressed, this is a finding of the stage, not a failure |
| GCS under sedation, no blood gases | "Not assessable" (K6); comparison with mimic-code by class |
| K7 goes beyond the Sepsis-3 definition | Marked as a model assumption and checked only mechanically: two hypotheses with grounds |
| 84 admissions is not many | Enough for the mechanism. Full MIMIC-IV — after the stage (document 01, Sec. 6) |
| Culture dates without time (6 %) | `availableAt` by `storedate` with the end of the day; the share is taken into account in K5 |

## 8. Not part of stage 2

- Clinical validity of sepsis, kappa and metrics against a clinician (Aa4).
- The protocol of building by LLM + expert as a subject of checking (Aa3): the model is written, but reproducibility of the building is not claimed.
- DILI, HIT, delirium, chronic scenarios — stage 3 candidates.
- A bitemporal database as a second baseline implementation: it is enough to estimate what K4 would cost in SQL, from the R2 effort log.

## 9. Stage documents

| Document | When |
| --- | --- |
| 15 Stage 2 claims | [Ready](15-stage-2-claims.md): criteria, refinements, results of K1–K9 |
| 16 Stage 2 results | [Ready](16-stage-2-results.md): the Z4 log on two models, the decision on Ye1 / Ye2, debts |
| 17 Expert review of stages 1–2 | [Ready](17-expert-review-stages-1-2.md): review of documents 12–16 by a clinical expert (AI), a finalization proposal Ph1–Ph10 |
| 18 Project analysis and recommendations | [Ready](18-project-analysis-and-poc-recommendations.md): analysis of the state of the PoC and the order of finalization |
| 19 Demonstration | [Ready](19-demonstration.md): scenario, materials, rules for reading the chain |
| Description of the sepsis model | A section in 02 or a separate document, depending on size |
