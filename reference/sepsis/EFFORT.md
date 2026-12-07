# Effort log of the baseline implementation (K8)

*Translated from the Russian original, which is not published in this repository.*

Document 14, K8: what it costs to add to the Python baseline implementation what BSL gets from the design of the engine. The log is kept from the first line of `reference/sepsis/`, by stage. In R3–R4 the same work in BSL is recorded here too.

**Who measures and with what.** The baseline implementation is written by the same agent (Claude) that will write the BSL model. Agent hours are not an estimate of a programmer's labour: the code is written in minutes; the iterations of finding errors cost more. What is comparable between Python and BSL:
- lines of code;
- concepts that had to be introduced by hand: record identity, view, grounds, revision;
- defects found in the cross-check and the number of iterations to find them.

Agent time is given for completeness.

## Stage 1. Retrospective core and grounds (19 November, 14:18–14:29 UTC)

The mimic-code sources `sofa`, `suspicion_of_infection`, `sepsis3`, `gcs`, `bg` and their dependencies were read before the stage started (cross-check of the adapter records, `reference/mimic_code/records.py`).

| What | Lines |
| --- | --- |
| Reading the stream, merging updates by `id`, availability of the end and of the result separately (`records.py` without the view) | ≈ 95 |
| Hourly SOFA (`sofa.py`), with grounds for each component | 276, of which ≈ 25 are grounds |
| Suspicion and Sepsis-3 (`sepsis3.py` without the prospective part) | ≈ 85 |
| CLI and export (`__main__.py`), of which alignment to mimic (`--align`) is 30 | 129 |
| Cross-check with mimic-code (`compare.py`) | 104 |

Grounds (provenance) turned out cheap as long as they are needed only for the inference, not for revision. They are a tuple of record ids on the hour component, carried over into the 24 h maximum. This was enough to explain the discrepancies: for three stays, the early `sofa_time` was traced in `basis` to emergency department tests.

**Cross-check iterations: 6, implementation defects among them: 0:**

| No. | What was found | Whose defect |
| --- | --- | --- |
| 1 | Repeated antibiotics (the same drug at the same time) gave a Cartesian product in matching | Cross-check (`compare.py`) |
| 2 | Stays of excluded admissions got into the comparison | Cross-check |
| 3 | The vasopressor rate was rounded to 4 digits: 0.100003 → 0.1 at the "> 0.1" threshold (25 hours, 10 stays) | Adapter |
| 4 | An infusion started 5 min before `intime` was not assigned to the stay: mimic assigns rows by `stay_id`, and the stream did not have it | Adapter: `stay_id` added to `sourceRef` |
| 5 | Alignment excluded emergency department blood gases, while mimic joins `bg` by `subject_id` and sees them | Alignment (the join was misread) |
| 6 | A 1 h discrepancy in `sofa_time` from the hour grid: mimic counts from the first heart rate | Data: class `grid:first_heart_rate`, alignment via `icustay_times` |

Adapter defects 3 and 4 were not found by the record cross-check. Its value tolerance was 1e-4 (now 1e-9); it did not check membership in a stay. Only the cross-check of the inferences found them.

## Stage 2. The "known by t" view and the recognition time (K4, K5; 14:29–14:31 UTC)

| What | Lines |
| --- | --- |
| `Patient.known(t)`, `Patient.times()`: records with `availableAt ≤ t`; the end of an interval and a culture result have their own availability | 30 |
| `score_stay(until)`: only hours that ended by *t*; an unclosed infusion or ventilation runs until *t* | ≈ 10 |
| `prospective()`: recomputation from scratch at each moment data of the stay arrive, course of the inference, recognition time | ≈ 45 |
| Output to CSV (`recognized_at`, `revisions`, `course`) | ≈ 10 |

Concepts introduced by hand:
- availability for each field of a record, not only for the record;
- a rule for an unclosed interval;
- the "hour ended by *t*" boundary;
- the course of an inference as a list of changes.

Revision is a comparison of snapshots, not an event: to know what changed and why, you have to store snapshots and compare the grounds.

Defect: the revision counter at first also counted the transition "suspicion present, no sepsis → sepsis" (19 "revisions" instead of 1). Found while examining the result.

Cost: 56 s versus 1 s for the retrospective pass (257 admissions, about 80 stays with suspicion). The view is a full recomputation at every moment; there is no incrementality.

## The same work in BSL: model v1 (R3; 19 November, about 17:15–18:10 UTC)

The model was written from the text of the definitions (Singer 2016, Seymour 2016, the SOFA table), not from the code of this implementation. So the two sides have different definitions (document 14, "Result of R3"), and the line counts are comparable only roughly.

| What | Lines |
| --- | --- |
| `model/sepsis.bsl`: property declarations | ≈ 165 |
| `model/sepsis.bsl`: rules — observation scores, suspicion, window, components, baseline scores, increase, case, K7 | ≈ 240, of which 10 Let |
| `model/sepsis-init.bsl` | 11 |
| Validator: `--with`, merging models by name, marking the SOFA table, culture without `value` | +42 / −22 |
| Profile `eval/profiles/sepsis.cjs` | 101 |

What was not written by hand in BSL, but in Python would have to be written or already had to be:
- the as-of-*t* view and the recognition time: feed by `availableAt`, `recognizedAt` is the clock at the moment of the inference;
- revision is a new event with `Cause`;
- grounds are `Cause` and grounds relations;
- a second model on the same observations is a separate package on the AKI graph. The kidney component reads the AKI model's `uo24h` and its creatinine, and K7 reads its case.

Defects found before the result:

| No. | What | How found |
| --- | --- | --- |
| 1 | Baseline scores via `MinOf` over a series — no relation to the selected observation, the grounds are not in `Cause` | Validator, rule 7, before the first full run |
| 2 | `flag == "unable"` with `flag` absent gives U (3VL), not F. `gcsUnable` was not computed, the GCS sum not once out of 3210 | Structural check: CNS "not assessable" in 770 of 770 suspicions |
| 3 | The validator did not know a culture without `value` (the `value` role belongs to `result`) | Validator (a validator defect) |

Defect 2 is of the same kind as the "silent strict miss" Ye5 of document 13: the expression does not fail, it silently gives no value. Only a check by meaning caught it.

Execution cost: a MIMIC demo run with AKI and sepsis takes 1309 s in 8 processes, versus 513 s without the sepsis model (×2.6). The baseline implementation: 1 s retrospectively and 56 s with views.

## Checks K1–K9 (R4; 19 November, about 20:00–23:00 UTC)

What was needed on the BSL side to check the claims that would have to be built in Python:

| What | Lines | What it is |
| --- | --- | --- |
| Revocation time of an event in the replayer export (`deletedAt`) | ≈ 6 | The engine remembers whether an event is deleted, but not when. The commit number of the revocation is captured by substituting the journal's `markDeleted` |
| View at *t* from a single run (`eval/slice.cjs`, view function) | ≈ 10 | Filter: recorded by *t* and not revoked by *t* |
| Reference for the view: a run of the stream cut at *t* (`replay.cjs --cuts`) and comparison by id (`eval/slice.cjs`) | ≈ 30 + 90 | Only for the check; not needed in operation |
| Shared grounds of two models (`eval/plural.cjs`) | 114 | Intersection of `Cause` closures; the link is in the graph, the script only reads it |
| Cross-check of three implementations with classes (`eval/sepsis-reference.cjs`) | 133 | Class by the grounds of both sides |

The view costs ≈ 10 lines of filter and one export field, because the course of every inference is already in the event journal. Check: 200 views, 0 differences (document 15, K4). In the baseline implementation the same view is either a full recomputation at every *t* (exists, 56 s for all arrival moments) or storing the course of every inference with recording and revocation times (a bitemporal table; not written).

Defects found in R4:

| No. | What | Whose |
| --- | --- | --- |
| 1 | After the last record of a cut stream, the clock ran on the hour grid up to the arrival time (a full run skips it) — 30 s instead of 1 s and extra ticks | Replayer, new `--cuts` mode; found on a trial view |
| 2 | Cutting kept the patient record if *t* was earlier than all records | Replayer, `--cuts` |
| 3 | Booleans in the export are `1`, not `true`: "held at baseline zero" was counted as 0 of 87 | Check script |
| 4 | A score whose `Cause` holds the earlier grounds relation was counted as "without grounds" (222) — this is class 3 of the Z4 log | Check script |

No defects of the sepsis model were found in R4.

## Stage 3. Bitemporal table of inferences (Ph2 of document 17; 22 November)

The goal is to compare BSL not with recomputation at every *t*, but with what an engineer would do: one pass over the arrival moments, at each one only the affected hours are recomputed, and each inference is stored as a row with recording and revocation times. Code: `bitemporal.py`; how to run it: README.

| What | Lines |
| --- | --- |
| Version table: recording, revocation, `as_of` view (`tx_from ≤ t < tx_to`) | ≈ 28, of which the view is 8 |
| Impact rules: which hours a new record or a field that became known late affects | ≈ 27 |
| Pass: visible version of a record, recomputation of affected hours, 24 h maximum, suspicions, choice of sepsis by window | ≈ 125 |
| Course of the sepsis inference from the table | ≈ 12 |
| Check against full recomputation (`--check`) | ≈ 31 |
| CLI and export | ≈ 71 |
| `sofa.py`, `sepsis3.py`: scores of selected hours only, choice of sepsis as a separate function | +11 |

Concepts introduced by hand:
- a version of an inference with recording and revocation times;
- the version of a record visible by *t* (the same as `Patient.known`, but per record);
- **impact rules** — which hours to recompute after a record: the hour of its own time for tests, 4 h ahead for bedside FiO₂, 6 h for GCS, 23 h for urine output, from the start to the current moment for infusions and ventilation, the hours after the end for their end, all hours for a stay;
- propagation to the 24 h maximum: 23 h after the affected hours;
- new hours by the clock and removal of hours after the end of a stay.

The impact rules are a second description of the `sofa.py` windows. They are not derived from the rules; they are written from them. When a rule changes, they have to change with it, and an error in them silently gives a stale inference. It is visible only by a cross-check with full recomputation, so the check remains part of the implementation.

**Check** (257 admissions, 35 134 arrival moments):
- at 22 621 moments in the window that the prospective recomputation covers (80 stays with suspicion), the table rows matched full recomputation: hour scores, 24 h maximums, suspicions, sepsis — values and grounds. 0 differences;
- 257 `as_of` views at random moments (one per patient, seed 1) matched the table snapshot at that moment;
- the course of the sepsis inference for 80 stays matched `prospective` (recognition time and all changes, including the revision of M20044587).

**Size and cost.** 162 419 rows on 148 310 keys; 53 659 hours recomputed over the whole pass. Time: 7.9 s including writing the table (34 MB CSV) versus 55 s for full recomputation and 0.7 s for the retrospective pass. The table covers all stays and all time; full recomputation covers 80 stays in the window.

**Iterations: 3, defects among them: 1:**

| No. | What | How found |
| --- | --- | --- |
| 1 | The course of the inference also counted as a change the replacement of an antibiotic or score with the same time of suspicion and `sofa_time` | Cross-check of the course with `prospective` |
| 2 | 24 s: the choice of sepsis went through all suspicions × all hours at every moment | Profile |
| 3 | Skipping stays without suspicion did not save time: ICU stays have SOFA ≥ 2 in almost all hours. The choice was made by searching the suspicion window in the sorted hours with SOFA ≥ 2 — 7.9 s | Profile |

The impact rules gave no discrepancies from the first version.

**What the table does not give:**
- the grounds of a revision is a difference of versions by key: the row has the grounds of the new value, but no link "this record shifted this inference". In BSL this is the `Cause` of the new event;
- the view only at arrival moments: hours that ended between records appear with the next record (as in `prospective`). In BSL the clock runs by `Sim Clock`.

**Result for K4.** Storing the course of inferences is cheap in Python too: the table with the view is about 30 lines, the view is a filter, as in BSL. What is expensive is maintaining it incrementally: about 160 lines of the pass and impact rules. The impact rules repeat the windows of the rules, and their correctness rests on the cross-check with full recomputation. In BSL the engine does this part: dependencies are taken from the rules' queries, and the view is ≈ 10 lines of filter over the event journal.

## What the baseline implementation does not have and what it would cost

The estimate was made before the BSL work. The actual work on both sides is in the sections above.

| What | In BSL | In Python |
| --- | --- | --- |
| View at *t* from a single run (K4) | A property of the event journal: inferences with recording time | Bitemporal table (stage 3): ≈ 190 lines, of which impact rules ≈ 27 — a second description of the rule windows |
| Grounds of a revision (K5): which late record shifted the inference | `Cause` of the new event | Comparing two snapshots and the difference of grounds |
| A second model on the same observations (K1, K2) | A separate package on the same graph (R0) | There is a shared loader; there are no shared grounds between the two codes, linking by record ids |
| Competing explanation (K7) | Two inferences with grounds | An explicit structure of hypotheses |
