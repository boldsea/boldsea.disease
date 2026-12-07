# Decisions on the engine questions

*Translated from the Russian original, which is not published in this repository.*

*The outcome of the review with the architect of the four questions the "AKI Course" PoC put to the engine (Ye1b, Ye4, Ye5, Ye9): what changes in the engine, what goes into the model and the checks, what was handed over to other tasks*

Revision 12 · 28 November 2026 (rev. 12 — Sec. 10.1) · to [20-questions-to-engine-architect.md](20-questions-to-engine-architect.md) · engine — `9b587dad` (full run — `97b18a5b`, Sec. 7) · section 1 is implemented and merged into the engine `main` (D-203, T-489); Ye4 is closed by the engine decision D-201, item 3.4 is done in the models; items 3.1 and 3.3 are done in the models (AKI v2.12, sepsis v1.4) and the order dependence [O2] is fixed (AKI v2.13, Sec. 4), checked on samples and by a full run on 26 November on the accelerated engine `97b18a5b` (Sec. 7); related engine decisions D-200 and D-202 — Sec. 8; run speed — Sec. 9; status — in Sec. 7; of the checks in Sec. 4 both permutations are done: loading as a single package ([O2]) and a run with a permuted arrival order on the full set (Sec. 4, revision 8); following it, ties and `Condition` are fixed (AKI v2.14, sepsis v1.5, SA-AKI v1.1), the full regression passed; the coverage report and the revocation check are done on the finished package (Sec. 4, revision 9)

---

## Main conclusion

Of the nine items of document 20, what remains for the engine is one language addition and one rule for writing `Cause`. The rest is either explicit semantics that the model must write down, or checks after the run, or another engine task.

The general principle of the review: the required semantics is fixed in the model explicitly and is visible in the graph. The engine does not guess the author's intent and does not keep hidden calculations "as of the moment of the query".

| Item | Outcome | Where it is resolved |
| --- | --- | --- |
| Ye1b. Grounds of an inference from absence | "Searched and not found" is a status value | Model — done (item 3.1) |
| Ye4. Actor of the case header | The actor is given in the BSL line after ` ~` (D-201) | Engine — done (T-477); model — done (item 3.4) |
| Ye5. Silent strict miss | An explicit assumption in the model; a coverage report after the run | Model, PoC checks |
| Ye9.1. A ring through a query filter | Allowed by design; an error is visible from the `Cause` of the revocation | Specification, model |
| Ye9.2. `Immutable` with withdrawn grounds | A "current inference + act" pair with an explicit support status | Model — done (item 3.3), full run passed; awaits a run with permutation |
| Ye9.3. Revocation by condition (`Revoke`) | Not introduced; the revocation gets grounds | Engine (the `Cause` rule) |

---

## 1. What changes in the engine

### 1.1. The `IsDeleted` function

**Semantics.** A value withdrawn by `Delete: 1` is not an erased fact but a new fact, "value withdrawn", with its own actor, time and `Cause`. An expression must be able to read it. Right now a "withdrawn" slot cannot be told apart from a slot "that never had a value".

`IsDeleted($$.prop)` returns "yes" or "no", always definite, like `IsDefined`.

| Slot state | `IsDefined` | `IsDeleted` |
| --- | --- | --- |
| There was no value | no | no |
| There is a value | yes | no |
| Value withdrawn, slot empty | no | yes |
| Withdrawn and written again | yes | no |
| Overridden by a new value | yes | no |

- For `Multiple`, "withdrawn" means: all elements are deleted, the slot is empty.
- The scope is only the property slot along the path. A deleted individual is not included.
- The value is read the usual way; the function only answers the question "is it withdrawn".
- Expression access to the date, actor and `Cause` of the clearing event is not introduced.

**Relation to D-197.** This is the "specific applied case" that D-197 allows. The boundary: the slot state is read, not the history. `$(EVENTS, …)` and the projection visibility rule do not change.

### 1.2. The clearing event in `Cause`

When an expression reads a withdrawn slot — through `IsDeleted` or by an ordinary read — the clearing event gets into the `Cause` of the inference.

- The engine fills `Cause` by what was read, not by what was returned: the function returns "yes / no", it does not hand out the event identifier.
- A reference in `Cause` to an event outside the projection is standard behaviour: overridden values are already referenced this way. `Cause` is read by chain extraction and journal audit, not by the model.
- Consequence: a revocation of an inference due to a vanished input (scenario S4 of document 20) gets a non-empty `Cause` — the clearing event of the input, and through it the cause of the original clearing. A legitimate revocation and a model error can be told apart from the journal.

### 1.3. Entries in the specification

- A ring through a query filter (a property restricts the query from whose results it is inferred) is allowed by design and will stay allowed.
- The reading rule for `Immutable`: it is an act — a decision taken once — not a current inference.
- In the list of typical errors in `BSL-Spec-LLM`: comparing an optional property gives "unknown", not "false"; the assumption "no value means no" is written explicitly (`IsDefined(x) && x == …`, `Coalesce`, `Default`).
- There too: an inference of "no" reads a status value, not an empty slot.

### 1.4. What came out during implementation

- **Storage of the clearing event.** The mark is found by the withdrawn value regardless of whether the mark itself is visible in the projection; this does not affect the reference from `Cause`.
- **Snapshots.** A graph restored from the journal answers `IsDeleted` the same way as the original (checked by a test). A snapshot without history carries no clearing facts: in a graph restored from it `IsDeleted` gives "no". This is recorded in the engine decision as a consequence.
- **Wake-up.** An inference that reads `IsDeleted` is recalculated both when the slot is cleared and when it is written again (checked by a test).
- **Own slot.** The clearing mark of the slot being computed does not go into its `Cause` — just like its previous value.

---

## 2. What was handed over to other engine tasks

- **Ye4 → T-474, closed on 24 November by decision D-201** (implementation — T-477, `0f2d5739`). Both PoC requirements are met:
  - the actor is written after ` ~` in every BSL line, including in a package produced by an attribute with `DataType: BSL` (item 5 of D-201, test `storage.line-actor.test.ts`);
  - the gates (`Permission`, `Condition`, birth) are checked for the named actor the same way as for the session actor (item 3).

  Limitations of D-201 that matter for the models: each line has its own actor — the actor of the individual's line does not carry over to nested lines; in a `DataType: BSL` package the system actors `engine`, `system`, `view`, `agent` are forbidden; an unknown actor means the whole package is rejected. The journal format changed to version 2: `base: type: value ~ actor # id: model: cause: date`.
- **Renaming `Delete` → `ClearValue`** and the question of what remains of deletion (a value, a `Multiple` element, an individual, a model member) — a separate architect decision. Not required for the items of this document.

The framing of Ye4 through actor roles and `Permission: engine` is dropped: the semantic author of a decision is expressed through `Act`; the `actor` field is the one who wrote the event, and is also the subject of `Permission`.

---

## 3. What goes into the model

### 3.1. Inference from absence — a status value (Ye1b)

If there was no value, there is nothing in the graph, a read gives ⊥, and an inference from it has no grounds. "Searched and not found" is knowledge, and the model writes it down as a value:

```bsl
: Relation: ventilationAtGas
:: SetValue: First(&vent)
: Attribute: ventilationSearch          # found / absent
:: SetValue: Count(&vent) > 0 ? "found" : "absent"
: Attribute: ventilated
:: SetValue: $.ventilationSearch == "found"
```

- The `absent` status has the window bounds in its `Cause` (the engine already works this way).
- The upper layer reads the status of the lower one; queries are not expanded in every expression: the layering of the model is preserved.
- Apply to the three places of document 20: `ventilated`, `assessment` / `missing` (the chain under `baseline`), `episodeStatus` (the chain under `resolvedAt`).

**Done** (AKI v2.12, sepsis v1.4). The three places of document 20 and three more found on a sample are the same case:

| Inference | The status it now reads | `Cause` of the "not found" status |
| --- | --- | --- |
| `ventilated` at a blood gas (sepsis) | `ventilationSearch` = found / absent — the same ventilation query as in `ventilationAtGas` (shared `Let`) | the blood gas moment, the patient |
| `assessment`, `missing` = baseline / prior48h at a creatinine | `baselineSearch` = found / absent and `n48h` (number of measurements over 48 h, existed before) | `n7d = 0` (bounds of the 7-day window), baseline policy |
| `episodeStatus` = open at an AKI case | the last abnormal value `lastAbnormalAt`, if absent — `onsetAt`; a revoked end — the clearing event (item 1.2) | — |
| `missing` = weight at urine output | `weightSearch` = found / absent — whether the patient has a weighing | the patient of the record |
| `renalDelta` = 0 at an antibiotic (sepsis) | `renalSearch` = found / absent — renal measurements in the SOFA window | bounds of the SOFA window |
| `basis` = inferred at the case stage from urine output alone | `uoEvidence` — the evidence from which the stage is inferred | — |

The "found" statuses have the same grounds — the records found by the query. The statuses, like the inferences before, are read by the upper layer; queries are not expanded in the reading expressions.

Checked on 15 MIMIC demo patients with three models (among them M22081550 from document 20) and 12 train patients: the final values and history of all previous properties matched the run on v2.10 / v2.11 (except the texts of the birth packages, item 3.4). Computed events with an empty `Cause` in the MIMIC sample were 156 (`missing` 66, `ventilated` 43, `assessment` 33, `basis` 6, `episodeStatus` 5, `renalDelta` 3), now 0; in train — 349 (`missing` at urine output 275, at creatinine 48, `assessment` 24, `basis` 2), now 0. Active `engine` events were counted. Full run (Sec. 7): class 2 of the Z4 journal for AKI on train — 2847 → 0, on MIMIC — 0; for sepsis on MIMIC — 291 → 27. The remaining 27 are `Model Antibiotic` inferences over SOFA components (`sofaUnknown` 20, `sofaDeltaMeasured` 6, `sofaWorstTotal` 1) for 4 patients where no component is assessed; this is the open part below. The final values and history of the previous properties matched on all sets.

Not done: in sepsis, inferences over SOFA components (`sofaDelta`, lists of unassessed components) read empty scores. As long as there is an assessed component alongside, `Cause` is not empty; when none is assessed, it is empty — 27 events of the full run. A status per component was not introduced.

### 3.2. An explicit assumption in comparisons (Ye5)

The GCS sum and similar: a comparison of an optional property is guarded explicitly. The fix is already in the model; the rule goes into the specification (item 1.3).

### 3.3. Current inference and act (Ye9.2)

By design, only acts (`Immutable`, birth of an individual) depend on the arrival order of the data. A current inference depends on the set of known facts and their subject time.

```bsl
: Attribute: endAtCurrent        # current inference
:: SetValue: <episode end rule>
: Attribute: endAt               # act
:: SetValue: $.endAtCurrent
:: Immutable: 1
: Attribute: endAtUnsupported    # support status of the act
:: SetValue: IsDefined($$.endAt) && (IsDeleted($$.endAtCurrent) || $.endAtCurrent != $.endAt)
```

**Not confirmed.** The architect accepted this distinction and the pair of properties conditionally: a run is needed. If problems arise, the question is reviewed again.

**Done** (AKI v2.12). The episode end `resolvedAt` remains a current inference: it is still read by the case evidence, the birth of the next case, sepsis and SA-AKI, and a late result from the hold window still revokes it (M9). It was not renamed to `resolvedAtCurrent`, so as not to touch its readers. Two properties were added that nobody reads:

```bsl
: Attribute: resolvedAtAct              # act: the end, once declared
:: SetValue: $.resolvedAt
:: Immutable: 1
: Attribute: resolvedAtActUnsupported   # support status of the act
:: Condition: IsDefined($$.resolvedAtAct)
:: SetValue: IsDeleted($$.resolvedAt) || $$.resolvedAt != $$.resolvedAtAct
```

This is the first use of `IsDeleted` in the PoC models.

Checked on P0058 (train) — the only end revocation in all finished runs of the package. The end 11.06 05:52 is declared in commit 241, the act has the same value, unsupported — "no". In commit 245 the creatinine `scr-P0058-11` arrives (1.24 at baseline 0.94, threshold 1.24) from the hold window: `resolvedAt` is revoked, the act holds, unsupported — "yes", `episodeStatus` is open again. The chain can be traced: the "yes" support status has the clearing event of `resolvedAt` in its `Cause`, and the clearing has `scr-P0058-11` and the clock. On the MIMIC sample there are 12 acts, all supported. The inferences of the previous properties did not change.

Left for a run: arrival-order permutation (Sec. 4) — by design only acts depend on it, and `resolvedAtAct` with the support flag should show this explicitly.

### 3.4. Actor of case birth — done

The case birth packages name the actor; `Permission: dataFeed` is removed from the case models.

- `model/aki-course.bsl` declares the actor `registry` and the organization role `caseRegistry`. `engine` cannot be named: system actors are forbidden in a `DataType: BSL` package.
- All three `openCase` packages (birth by creatinine, by urine output, by RRT start) and the `openSepsis` package in `model/sepsis.bsl` write every line with ` ~ registry`: the individual, `Model`, `patient`.
- `Model AKICase` and `Model SepsisCase` have `: Permission: caseRegistry` instead of `: Permission: dataFeed`. The data stream can no longer create a case; a case is created only by the birth package.

Checked: validator — 0 errors for both configurations; a run of one MIMIC patient (`M20044587`, both cases) with three models — no rejections, the headers of both cases are written by `registry` (previously `feed`), their `Cause` is unchanged. Final values and history matched the old run, except the text of the two birth packages: ` ~ registry` was added to it. For the same reason the fingerprint `repro/fingerprint.json` will differ on the `openCase` and `openSepsis` properties — it has to be retaken after the full run.

Not checked: that writing a case header from `feed` is now rejected — a separate probe is needed.

---

## 4. Checks after the run (PoC)

| Check | What it catches |
| --- | --- |
| Coverage report: for each property with `SetValue` — individuals and values | A rule gave not a single value (GCS, F2 of report 08) |
| Computed events with an empty `Cause` | An inference made from an empty slot instead of a status |
| Revocations whose `Cause` holds only the clearing event of an input | A vanished input, including the S4 error |
| A run with a permuted arrival order | A current inference that depends on order; a ring with several stable states |

**The first permutation result — loading onto the stand (item 7, "Stand").** A patient's data as a single package is the extreme case of permutation: all records arrive at once. For three MIMIC patients the current clinical inferences matched the step-by-step run; the acts differed, as they should. One place was found where a current inference depends on order: `nephrotoxicActive` and `recRepeatScr` have `Condition: IsUndefined($$.resolvedAt)` ([O2], optimization of v2.1). In a step-by-step run, after the episode end `Condition` stops letting the recalculation through, and the value freezes at the last one: the resolved case M20973395 keeps `nephrotoxicActive` and `recReviewNephrotoxics = 1`. When loaded as a single package, they are absent. The fix is the same scheme as for M9: the condition in `SetValue` (⊥ revokes), not in `Condition`.

**Fixed (AKI v2.13).** `nephrotoxicActive` — `IsUndefined($$.resolvedAt) ? <query> : undefined`; for `recRepeatScr` the `Condition` is removed (`SetValue` already gave "no" at the end). The clock is still not read for a resolved case: `?` does not evaluate the second branch. Checked:
- the three patients of document 19 — step by step and as a single package: only the acts differ (`recognizedAt`, `suspicionRecognizedAt`, delays) and the birth act (`caseLabel`, `openCase`, `sepsisLabel`, `openSepsis`);
- 15 MIMIC patients step by step, v2.13 against v2.12: 13 final values changed, all for resolved cases — for six cases `nephrotoxicActive` is withdrawn and `recReviewNephrotoxics` became "no", for one `recRepeatScr` = "no" instead of absent; the rest matched;
- 12 train patients: recommendations did not change (there are no nephrotoxics in the synthetic data).

It was expected that class 3 of the Z4 journal would change: the pairs `recReviewNephrotoxics ← Delete` (30 in Sec. 7) were thought to be a consequence of the frozen relation. The full run did not confirm this: on train class 3 is the same 109, pairs `recReviewNephrotoxics ← Delete` — 31. They arise in an open case: `nephrotoxicActive` is withdrawn and written again, the recommendation stays "yes", and its `Cause` stays on the clearing mark (Ye2, item 7). [O2] concerned only the values after the episode end.

**A run with a permuted arrival order (26 November, revision 8).** The facts do not change: the same records and the same field values, including `availableAt`. Only the moment of feeding changes. `eval/permute.cjs` gives each record an `arriveAt` between its availability and the end of the patient's data; an update of a record arrives no earlier than its first version. The replayer feeds records by `arriveAt`, and with `--exact-end` puts the last tick exactly at the end of the run, so the final clock is the same. There are two permutations:

- "shift" — a delay of up to 24 h (seed 1): 3.5 % of record pairs in train and 3.1 % in MIMIC are in a different order;
- "uniform" — a record arrives at any moment up to the end (seed 2): 34.8 % and 36.1 % of pairs; history before admission arrives in the middle of the admission.

The sets are train (200) and MIMIC demo with three models (257), engine `6aa27d0b`. The comparison is made by `eval/permute-compare.cjs`: for each "individual | property" key the set of active values is taken. Acts (`recognizedAt`, delays, `resolvedAtAct` with the flag, birth acts) are counted separately, as are numbers that match to within 10⁻⁹. The base run with `--exact-end` matched the package run on all current properties.

| | train, shift | train, uniform | MIMIC, shift | MIMIC, uniform |
| --- | --- | --- | --- | --- |
| Rejected records, feeding before availability, different final clock | 0 | 0 | 0 | 0 |
| Patients with different acts | 93 | 93 | 173 | 173 |
| Patients with different current values | 0 | 8 | 28 | 46 |
| — only `MinBy` / `MaxBy` ties | — | — | 25 | 21 |
| — a different split into AKI episodes | — | 4 | 3 | 15 |
| — only `lowerLimit` (`Immutable`) | — | 4 | — | 2 |
| — other: orphaned sepsis case, stuck values, episode end | — | — | — | 8 |
| Patients with numbers differing by less than 10⁻⁹ (order of summing urine output, Ye6) | — | — | 98 | 105 |

The "current inference + act" pair (item 3.3) is consistent in all six runs: the flag `resolvedAtActUnsupported` is "no" exactly where the active `resolvedAt` matches the act. Unsupported acts in the base runs: 1 of 94 (P0058) and 0 of 93; in the uniform runs — 26 of 90 and 55 of 105. The act holds, the current inference is revised, and the discrepancy is visible as a fact. Ye9.2 is confirmed.

The following current inferences depend on arrival order.

1. **Ties without a key by label.** `cultureBefore` and `cultureAfter` (`MinBy` by `observedAt`) and `weightObservation` (`MaxBy` / `MinBy` by `observedAt`) with equal times pick the record that arrived first. M3 closed the ties in the creatinine and SOFA windows, but these three remained.
   - Cultures with the same collection time (blood and stool in the same minute) — 25 patients. Further down the chain only the culture time is used, so `suspicionAt` and everything that depends on it does not change.
   - Weight — for one patient (M28889419: 72.3 and 72.5 kg in the same minute). `weightKg` and urine output per kg for 36 hourly records change because of it.

   The fix is a key by label, as in `onsetSuspicion`: `MinBy(OrderBy(…, $It.$Value), …)`.
2. **The episode-end ring with two stable states.** `resolvedAt` is inferred from `creatinineEvidence`, and `creatinineEvidence` is bounded on the right by the same `resolvedAt` (M9). Two outcomes are possible:
   - the end is already confirmed by the time a positive creatinine after recovery arrives — the observation ends up outside the episode and gives birth to a new case;
   - the confirming normal values arrived later — the observation falls into the evidence of the open episode, and the end moves past it.

   Both states are consistent, and the engine stays in the one it reached first. Example — P0249: without permutation two episodes (end of the first 15.07, start of the second 19.07), with the uniform permutation — one episode up to 21.07. With delays of up to a day this happens for 3 of 257 MIMIC admissions and 0 of 200 train patients; with the uniform permutation — 15 and 4.
3. **Birth is an irreversible act.** A case is born the first time the condition holds and is not deleted (F13). For three MIMIC admissions under the uniform permutation `sepsisStatus = met` held for a while, and a sepsis case was born. Later the status of all antibiotics went back to "not assessable". The case remains without `sepsisOnsetAt`, that is, without a current inference of sepsis, but it is visible in the list of cases. The second AKI episode from item 2 remains in the same way if the ring moves into the "one episode" state after its birth.
4. **Sticking through `Condition` ([O2]).** `saAkiStatus` (`Condition: IsDefined($$.sepsisOnsetAt)`) and `sepsisWithoutRenal` (`Condition: IsDefined($$.renalAlternative) && …`) freeze when the condition stops holding. On the orphaned cases from item 3, `notMet` and `open` remain; two cases have `sepsisWithoutRenal = 1` with no competing explanation. The fix is the same scheme as in v2.13: the condition moves into `SetValue`.
5. **`lowerLimit` with `Immutable`** is computed once at the birth of an episode from the `resolvedAt` of the previous one. If the `resolvedAt` of the previous episode is later revised because of a normal creatinine taken earlier but arriving later, the bound stays as it was. For 6 cases it differed, while the episode onset and the other inferences did not. By meaning it is an act; this is intended (M1).

Items 1 and 4 are model fixes of the same kind as M3 and [O2]. Items 2 and 3 are a property of the scheme: the birth of an individual is an act, and the M9 ring has two solutions. For the PoC this is written into the limitations: the current split into episodes and the set of cases depend not only on the facts but also on the order of their arrival. On real MIMIC delays this is rare (1 %); under strong permutation — 6 %. Options for the future: a "case not confirmed" status instead of deletion, and re-checking the birth rule when the end of the previous episode is revised.

**Fixed (AKI v2.14, sepsis v1.5, SA-AKI v1.1; document 22, T14, T15).**

- `weightObservation`, `cultureBefore`, `cultureAfter`: the set is first ordered by label (`OrderBy(…, $It.$Value)`), so that with equal times the choice does not depend on arrival order.
- `sepsisWithoutRenal` and `saAkiStatus`: `Condition` is removed, the condition is moved into `SetValue` (`… ? … : undefined`), as in v2.13.

Validator — 0 errors for both configurations.

A repeat run with permutation on MIMIC with the new models: patients with different current values became 3 instead of 28 under shift, and 23 instead of 46 under the uniform permutation. No ties or stuck values remain. The remainder:

- split into episodes (item 2) — 3 and 15 admissions;
- episode end with the same number of episodes — 3;
- orphaned sepsis case (item 3) — 3;
- `lowerLimit` (item 5) — 2.

The base run with the new models matched the package run on all current properties.

Full regression `repro/run.sh` on the new models (engine `6aa27d0b`, 22 min):

- **Fingerprint.** Results and history matched for all sets except `cf-pair`. There, in two variants (`M20338077~cf5`, `M27189241~cf5`), after the time shift two cultures ended up in the same minute, and the choice by label did not match the previous choice by arrival order. Only `cultureBefore` and `pairCulture` differed. On the original MIMIC data the choice by label matched the previous one for all patients, including the weight of M28889419.
- **Expected figures.** One changed: "SA-AKI revisions from a new sepsis onset" — 9 → 12 (Ph9). There are still 58 revisions, the transitions are the same. Three `saAkiStatus` revisions now also have `sepsisOnsetAt` in `Cause`: the condition moved into `SetValue` became part of the grounds, as in M6.

The fingerprint and `expected.json` were retaken from this run.

Commands (results in `out/t1/`):

```bash
node eval/permute.cjs out/repro/gen/stream_train.jsonl out/t1/train-uniform.jsonl --mode uniform --seed 2
```

```bash
node replayer/replay.cjs --exact-end --jobs 6 --stream out/t1/train-uniform.jsonl --out out/t1/train-uniform
```

```bash
node eval/permute-compare.cjs out/t1/train-base out/t1/train-uniform --json out/t1/cmp-train-uniform.json
```

Time on 6 processes: train — 1.5 min without permutation, 1.9 and 2.6 min with permutations; MIMIC — 4.7, 5.5 and 8.3 min.

The coverage report starts as a script in the PoC. The alternative named by the architect — a flag in the model, set when a value appears; not taken for the PoC, since there is always a run.

**Coverage report and revocation check (26 November, document 22, T2).** The script `eval/coverage.cjs` reads the finished exports of the full run: `out/repro/train` (200 patients, AKI) and `out/repro/mimic` (257 admissions, three models), AKI v2.14, sepsis v1.5, SA-AKI v1.1, engine `6aa27d0b`. Rules are taken from the model events in the graph: each `SetValue` with the property path (a nested one — through the parent). This gives 62 rules on train and 142 on MIMIC, as many as there are `SetValue` in the model files. Time — 4 s.

*Coverage.* Rules without a single value: two on each set, the same two: `caseLabel` and `openCase` of `Model RRT`, that is, case birth by RRT start (D8). This is not a rule error but a data gap: for all patients with RRT (12 in train, 5 in MIMIC) the case is already open by its start, and the `Condition` "no open case" does not let it through. The branch is not checked in any run; checking it needs a synthetic patient whose RRT starts without a preceding creatinine rise. GCS (F2 of report 08) is now covered.

One rule gave values, but none is active at the end of the run: `nephrotoxicActive` (34 values on train, 316 on MIMIC). This is as it should be: the relation shows nephrotoxic drugs active by the clock, and at the end the clock stands 48 h after discharge; for resolved cases it is revoked per v2.13.

The narrowest rules on MIMIC are onset by RRT (`onsetIntervention`, `rrtEvidence`, 5 patients) and the renal alternative for sepsis (`renalAlternative` — 2, `renalAlternativeEnded` — 3, `sepsisWithoutRenal` — 1). The median is 93 patients of 200 on train and 98 of 257 on MIMIC.

*Revocations.* Deletions of computed values by the engine — 246 on train and 1180 on MIMIC.
- With an empty `Cause` — 0.
- With a `Cause` made only of clearing events of inputs — 1 and 13, all at `lastScrAt`: the last creatinine of a case is revoked when its evidence `creatinineEvidence` is withdrawn (the M9 ring with `resolvedAt`).
- For each of them the chain of clearings can be traced to facts: data records (`feed`), the case birth package (`registry`) and computed values. Revocations without a root — 0.

The other revocations have a mixed `Cause`: clearings of inputs together with active values. Deletions of data records — 0.

There are no vanished inputs (S4) on the full set.

```bash
node eval/coverage.cjs out/repro/train out/repro/mimic --json out/t2/coverage.json
```

The replayer takes the moment of an event's deletion from the journal (format D-199) instead of substituting `markDeleted`. To check on events deleted together with their parent: they have no mark of their own.

After item 1.2 the `Cause` of some revocation events changes; the `repro/run.sh` reference values are recalculated. The inferences themselves should not change.

---

## 5. What is dropped

- Engine memory of the reads of a ⊥ computation (option 1 of Ye1b) and a separate "what was not there" field (option 2).
- Declaring the actor in the model, gates by origin, `Permission: engine` (Ye4).
- A warnings channel, a runtime miss counter, static rules (b) and "comparison with a literal" (Ye5).
- A validator rule about an unbounded query and a message about the composition of rings (Ye9.1).
- A mark of a suppressed revocation in the engine (Ye9.2, options 1 and 2).
- The `Revoke` restriction (Ye9.3).

---

## 6. What remains unchecked

- ~~The "current inference / act" distinction and the pair of properties from item 3.3~~ — checked by the run with permutation (Sec. 4): the pair is consistent everywhere, up to 55 unsupported acts of 105.
- ~~Whether the engine recalculation depends on the recording order for a fixed set of facts without rings~~ — it does not, except for the order of floating-point summation (Ye6). Ties without a key by label, `Condition`, the M9 ring and case birth depend on order (Sec. 4).
- The stand on the new engine — not started. The full regression passed on 26 November (Sec. 7).
- ~~Whether T-474 covers packages from a `DataType: BSL` attribute~~ — it does (D-201 item 5), see Sec. 2.
- That writing a case header from `feed` is rejected by the `caseRegistry` gates (item 3.4).

---

## 7. Implementation status

**Engine.** Commit `772a5971` in branch `claude/is-deleted-cause` from `665742ef`; on 25 November the branch was merged with the engine `main` (`71054fef`) and `main` was fast-forwarded to `9b587dad`. The numbers D-200 and T-479 turned out to be taken in `main` by the time of the merge (several `Condition` lines, `3208fd75`) — the decision was renamed to D-203, the task to T-489 (the commit message of `772a5971` keeps the old numbers). Merge conflicts were only in `DECISIONS.md` and `BACKLOG.md`; the code merged without edits.

- Core tests: in the branch before the merge 1101 pass; after the merge with `main` — 1118 pass, 17 skipped, no failures. Of these, 8 are new — five slot states, `Multiple`, manual clearing, the clearing mark in the `Cause` of an inference and of a revocation, wake-up on rewrite, a graph from the journal, writing by package.
- The specifications in the engine repository, `docs/specs/` (`BSL-Spec-LLM`, the Russian version, the grammar, `BSL-Spec-Analyst`, the operator reference), are extended per items 1.1–1.3.

**PoC probes on the new engine.**

- `probe/cycle.cjs`: one line changed — the revocation of the episode end in S4: `Cause` was empty, now it holds the clearing mark of the candidate.
- `probe/architect.cjs`: no changes — inference from "never was" stays with the model.

**Quick regression (`repro/run.sh --quick`).** All steps completed, the inferences did not change: the fingerprint of results and history, the comparisons with reference implementations, the counterfactuals, the structure — matched. There are two discrepancies with the expected values, both in the Z4 journal and both a consequence of item 1.2:

| Row | Was | Now | Reason |
| --- | --- | --- | --- |
| Class 2, inference from absence (empty `Cause`) | 2848 | 2847 | One inference that read a withdrawn slot got grounds |
| Class 3, grounds changed with the same value | 78 | 109 | New pairs `recReviewNephrotoxics ← Delete` (30) and `recRepeatScr ← Delete` (1): the inference read a withdrawn slot, later the slot was written again, the value of the inference did not change, and `Cause` stayed on the clearing mark |

The second row is the already known property Ye2 (with an unchanged value `Cause` is not updated), now visible on clearing marks too. After the merge, the quick regression on `9b587dad` gave the same result: the fingerprint matched, the same two rows differ. In `repro/expected.json` they are rewritten (2847, 109); the rest is untouched.

**Models.** Item 3.4 (Ye4) is done: AKI and sepsis — actor `registry`, gate `caseRegistry`. Then AKI v2.11 (Sec. 9) and items 3.1, 3.3: AKI v2.12, sepsis v1.4 — search statuses and the "current end + act" pair. Validator — 0 errors for both configurations.

**Engine build.** The replayer records the commit of the main `boldsea.loc` checkout, not the commit from which `dist` was built. The quick regression recorded as "`71054fef`" actually ran on a build from 24 November, 21:48 — before D-201 and D-202. The 25 November run on `9b587dad` ran on a fresh build (`eventflow-core`, `eventflow-bsl`, genesis). Proposal: the replayer refuses to work if `dist` is older than the engine commit.

**Done on 27 November (document 22, T6).**
- `meta` now records `engineCommit` — the last commit that changed the sources of `eventflow-core` and `eventflow-bsl`, that is, the build commit — and separately `engineHead`.
- The replayer and `stand/build.cjs` refuse to work if a package's sources were changed after its `dist` was built (by a commit later than the build or by an uncommitted edit). The bypass is `--allow-stale-dist`; the reason is written to `meta.engineStale`.
- Checked on a fake engine root: a fresh build, an edit without a commit, and a commit after the build. On the real engine the build from 26 November, 09:04, is built from `0efd484c`; after it only documentation commits came into HEAD (`6aa27d0b`).
- Result for earlier records: "`6aa27d0b`" in the documents and the 26 November fingerprint and "`0efd484c`" in the previous snapshot are the same build. In `repro/fingerprint.json` `engineCommit` is corrected to `0efd484c`, `engineHead` — `6aa27d0b`; the fingerprint check on the finished package — 0 discrepancies.

**Run time.** The "quick" mode (`--quick`) on `9b587dad` took about two hours: the counterfactuals of the `delay_onset_pair` pair — 47 min (≈ 16 per the README), MIMIC — 32 min (≈ 26), train — 13 min, train-oracle — 9 min, the bitemporal reference implementation and the sepsis base — 11 min. Analysis — Sec. 9.

**Stand (Aa2).** The kit is assembled by `node stand/build.cjs` into `~/boldsea-stand/applications/boldsea.disease/stage2/` (README there too): models — copies of `model/` without edits; F13 of the previous stand version (a ban on deleting individuals) — as a separate add-on `stand-guards.bsl`; F12 is not needed after item 3.4; the application `aki-app.bsl` — a vocabulary from the model declarations, screens for AKI, sepsis, SA-AKI and the antibiotic with SOFA. A patient's data is one replay package: a step-by-step run cannot be loaded onto the stand (`load` is one package, `commit` is one package), and the `.data.bsl` journal refers to application identifiers that are built by a hash chain from the whole graph. Patients — three from document 19 and P0058 for a live end revocation (data up to the late creatinine, then one `commit`). `--check` loads the kit into the in-memory engine together with the system applications: no rejections; for P0058 after `commit` the end is revoked, the act holds, unsupported — "yes". Comparison with the step-by-step run — Sec. 4. The kit was not loaded onto the live stand graph: this session has no stand tools. The old stand files (v2.1) are untouched; a line was added to the stand `CATALOG.md`.

**Full regression (26 November).** `repro/run.sh` in full: project `62887b5` (AKI v2.13, sepsis v1.4), engine — build from `97b18a5b` (T-490–T-492, Sec. 9.5). All steps completed with code 0, except the fingerprint comparison. Before the package — 15 MIMIC patients on the new engine against the same v2.13 on the previous one: no discrepancies in results and history.

The fingerprint against the 23 November reference (AKI v2.10, engine `665742ef`) differed in results for all sets, but only on explained properties:

| Properties | Reason |
| --- | --- |
| `baselineSearch`, `weightSearch`, `ventilationSearch`, `renalSearch` | Search statuses (item 3.1) |
| `resolvedAtAct`, `resolvedAtActUnsupported` | The episode end act (item 3.3) |
| `nephrotoxicActive`, `recReviewNephrotoxics`, `recRepeatScr`, `Delete` | [O2] (Sec. 4): for resolved cases the values no longer freeze |
| `openCase`, `openSepsis` | Text of the birth packages ` ~ registry` (item 3.4) |
| `primaryCopy` | The primary copy of a measurement (AKI v2.11, Sec. 9.1) |

The inferences that item 3.1 rewrote onto statuses (`assessment`, `missing`, `ventilated`, `renalDelta`, `basis`, `episodeStatus`) did not differ in results. History with the same result matched for all sets. The comparisons with reference implementations (Z9, mimic-code, the sepsis base, the bitemporal table), K1–K9, Ph9, Ph10 — no changes. There are three discrepancies with `expected.json`:

| Row | Was | Now | Reason |
| --- | --- | --- | --- |
| Z4, class 2 (empty `Cause`) on train | 2847 | 0 | Search statuses (item 3.1) |
| Z2, Z6, differences in counterfactuals | 821 | 852 | New properties: `baselineSearch` 29, end act 2 |
| Z2, Z6, of which traceable to the changed record | 792 | 852 | The previous 29 untraceable ones are `assessment` and `missing` from absence; now their grounds are `baselineSearch` |

Class 3 of the Z4 journal did not change (109) — see Sec. 4. The fingerprint and `expected.json` were retaken from this run.

**Not done.** (Loading the kit into the live stand graph — done later, see document 22.) All checks of Sec. 4 are done (coverage report and revocations — revision 9); the branch of case birth by RRT is not checked — no data. The fixes from the run with permutation are done (AKI v2.14, sepsis v1.5, SA-AKI v1.1). Statuses of SOFA components (item 3.1).

---

## 8. Related engine decisions taken in parallel

Besides those reviewed above, on 23–24 November the engine took two more decisions that affect the model language. Neither affected the PoC runs: the quick regression on `9b587dad`, where both are already in, gave the same fingerprint of inferences.

**D-200 (T-479, `3208fd75`). Several `Condition` lines are joined by AND.** This is syntactic sugar: the lines are assembled into `(1) && (2) && …`, and the engine evaluates the assembled expression as one line. OR — only inside a line. When a model is edited, a repeated line adds a requirement rather than replacing the previous one; replacing is possible only with `Delete: 1` on the old one.

- The PoC models have 23 `Condition` with a top-level `&&`: 12 in `aki-course`, 9 in `sepsis-records`, 2 in `sepsis`. The long ones (case birth conditions, `model/aki-course.bsl`, three places) can be split into the lines "no case yet" and "later than the end of the previous ones" — for readability of the listings in the article. Behaviour will not change; doing it is optional.
- For the PoC the rule "a line adds a requirement" makes no difference: the models are loaded from scratch.

**D-202 (T-315, T-413, `6b53416d`). An equal `Multiple` value in a package — a counting rule.** A value repeated K+1 times in a package, with K such values in the graph, gives a new event; repeating a package is safe.

- The replayer writes data as BSL packages, but each measurement is a separate individual; the `Multiple` properties of the models (`creatinineEvidence`, `uoEvidence`, `rrtEvidence`, `nephrotoxicActive`, `sofaUnknown`, `baselineAssumed`) are computed by the engine and are not written by packages. Creatinine duplicates (M3) are different individuals; the rule does not concern them.
- The T-484 limitation (an equal measurement by another participant between an agent's read and commit) does not apply to the PoC: there is one writer.

---

## 9. Run speed

The quick mode of the package on `9b587dad` took about two hours. A patient's time grows with the number of its events almost cubically: exponent 2.84 over 257 MIMIC admissions. The causes were analysed on two patients: M20900955 (5.2 thousand events) and M28258130 (22.7 thousand, the longest). Measurements — a CPU profile and a counter of `SetValue` evaluations per property.

### 9.1. What is fixed in the PoC

**Task distribution in the replayer.** The replayer used to split patients between processes in advance, round-robin. Now tasks are taken from a shared queue, the longest (by number of records) first (`replayer/replay.cjs`). The inferences do not change: 7 train patients and 4 K4 truncations matched the sequential run. Estimate from measured times at 6 processes:

| Step | Round-robin | Queue, longest first | Longest patient |
| --- | --- | --- | --- |
| Pair counterfactuals | 2791 s | 1912 s | 1670 s |
| MIMIC | 1918 s | 1379 s | 488 s |
| train | 783 s | 581 s | 287 s |

**Choice among equals in the creatinine windows (AKI v2.11).** On M20900955, 92 % of the `SetValue` time went to `priorMinObservation` and `baselineObservation`. One evaluation of theirs costs as much as one of `n48h` with the same query (about 0.7 ms), but there are 12 times more evaluations: 9549 against 771. The cause is the `OrderBy` introduced in v2.7 (M3): with it every new creatinine wakes the rule at the previous measurements, even though by the condition `observedAt < $.observedAt` it does not affect them. One `OrderBy` is enough for the effect to appear; without it, it does not.

In v2.11 `OrderBy` is replaced by a composite key, as in sepsis since v1.2: `MinBy(…, $It.value × scrTieScale + DateDiff($It.observedAt, $.observedAt))`, `scrTieScale` = 10¹² — a parameter of `AKI Settings`. The composite key does not distinguish records with the same value and moment. There are 9 such creatinine duplicates in MIMIC, 6 of them with different availability, so the choice between them would depend on feeding order — an M3 regression. Instead of a third key, an explicit measurement property `primaryCopy` is introduced: "there is no record with the same value and moment and a smaller label". The creatinine windows take only primary copies. The choice rule is the same as in v2.7, but now the copy is visible as a fact in the graph.

Checked, the inferences and history matched v2.10 (except the new property `primaryCopy` and the text of the birth packages after Ye4):

- 9 MIMIC admissions with duplicates — normal run; the normal and the oracle run choose the same grounds;
- 12 train patients — normal and oracle runs;
- M20900955: 17.5 → 6.8 s; M28258130: 133 → 121 s.

### 9.2. What remains with the engine

Questions to the architect: on long patients the time is spent not on evaluating rules.

1. **The admission environment copies subscriptions on every commit.** For M28258130, `SetValue` rules take 40 s of 122. 38 % of the total time is `_createAdmissionEnvironment` (D-185): for every commit a child store is created, and the whole subscription registry of the chain is copied into it (`forkSubscriptionsFromChain`). The registry grows with the graph, so the total cost grows quadratically. Question: is an admission environment possible on top of the parent's subscriptions without copying — a copy-on-write layer.
2. **A read through a link wakes the rule on any value of the same property.** `weightKg = @.weightObservation.value` is evaluated 334 thousand times with 10.6 thousand evaluations of `weightObservation`; `priorMin48h = @.priorMinObservation.value` — likewise. Apparently the subscription is precise by property and wide by individual: every observation has the property `value`, so any new observation wakes it. Question: a subscription to the specific individual the link points to.
3. **`OrderBy` over a query wakes the rule at previous elements** (item 9.1), while `Count` and `MinBy` over the same query do not. Worked around in the model, but the same exists in sepsis (`onsetSuspicion`) and in the `Last(OrderBy(…))` expressions of AKI.

### 9.3. The machine

The development machine has 4 performance cores and 6 efficiency cores, 24 GB of memory; during the runs 2.6 GB were in swap. At 6 processes the same patient ran 3.7 times slower than alone (M28258130: 488 s against 133). The number of package processes is `JOBS`; for timing measurements in the article — `JOBS=4` on an unloaded machine and the load average in the summary.

### 9.4. Not done

- ~~A full run with v2.11 and the queue~~ — passed on 26 November (Sec. 7, 9.5).
- ~~Questions 9.2 to the architect~~ — handed over, the engine fixed them (T-490–T-492, Sec. 9.5).

### 9.5. Engine T-490–T-492 and the full run

By 26 November three tasks on the questions of 9.2 came into the engine `main` (`97b18a5b`): T-490 — an admission environment with copy-on-write (question 1), T-491 — a read through a link is bound to the current targets of the link (question 2), T-492 — the query subscription is preserved through `Filter` / `OrderBy` chains (question 3).

Check before the package: 15 MIMIC patients, AKI v2.13 — results and history matched the previous engine; the sum of patient times 89.5 → 63 s.

The full package at 6 processes — about 21 min instead of about 2 h (23 November):

| Step | 23 November (README) | 25 November, quick | 26 November |
| --- | --- | --- | --- |
| MIMIC | 26 min | 32 min | 4.5 min |
| MIMIC-oracle | 20 min | — | 4.4 min |
| train | 17 min | 13 min | 1.7 min |
| train-oracle | 11 min | 9 min | 1.5 min |
| Pair counterfactuals `delay_onset_pair` | 16 min | 47 min | 2.6 min |
| K4 truncations | — | — | 1.5 min |
| Bitemporal reference implementation and sepsis baseline implementation | — | 11 min | 2 min |

The machine is the same; the load average at the end of the run is 4–5. The contribution of each engine task and of the replayer queue separately was not measured.

---

## 10. The imputed baseline is in the model (AKI v2.15, 28 November)

**Why.** Scripts should do only the interface and the infrastructure wrapping; everything the model states about a patient should be inferred in BSL. The MIMIC adapter did four different things:

| What | Kind | Decision |
| --- | --- | --- |
| Field mapping, units, value sets (antibiotics, nephrotoxic drugs, FiO₂, pounds → kg) | Interface (like HL7 / FHIR and a terminology server) | Stays in the adapter |
| Exclusion from the cohort: ESRD, early RRT without a creatinine rise (the rise by KDIGO) | Study protocol, not an inference about an included patient | Stays in the adapter, named a protocol (`adapter/README.md`, "Exclusions — study protocol") |
| `baselineImputed`: back-calculation of MDRD at eGFR 75 with a check for signs of CKD | Clinical inference: the model relies on it (`basis = "default"`) | **Moved into the model** |
| Spreading urine output over hours (`hourly_uo`) | Borderline: preprocessing, as in mimic-code | Stays in the adapter as explicit preprocessing; moving it is a separate task |

**What was done.**
- Model (AKI v2.15):
  - the patient has the data `age`, `sex` and the computed `ckdSign` and `baselineImputed`;
  - a new record model `Model Diagnosis` (`icdVersion`, `code`; `observedAt` is the admission time of that admission, `availableAt` its discharge);
  - the formula constants and the CKD codes are in `AKI Settings` (`mdrdEgfr`, `mdrdK`, `mdrdScrExp`, `mdrdAgeExp`, `mdrdFemale`, `ckdCode10`, `ckdCode9`);
  - the rule source `R-baselineImputed` (KDIGO 2.1.2, decision Ss6).
- `ckdSign` is code N18 (ICD-10) or 585 (ICD-9) in this or an earlier admission; `scrBeforeAdmission` is creatinine before admission (since rev. 12 a separate property, see below). `baselineImputed` is `Pow(mdrdEgfr / (mdrdK · Pow(age, mdrdAgeExp) · [mdrdFemale]), 1 / mdrdScrExp)` when there are no signs of CKD, with no race coefficient. The condition is in `SetValue`, not in `Condition`: the value is revoked when the sign appears ([O2]).
- The adapter feeds age at admission (`anchor_age` + year shift, which is how MIMIC gives age after de-identification), sex, and all ICD codes of this and earlier admissions with no filtering — 14,952 records for 257 admissions. The generator feeds age and sex.
- The reference implementation `reference/` computes MDRD and the CKD sign itself, from what is known by *T*; the reference tests — 39, passing.
- Validator: in a diagnosis record the role of `value` is played by `code` (the same time gates).

**Found along the way.**
1. *Two formulas.* The generator computed MDRD with the race coefficient 1.212 and rounded to 0.01; the adapter computed it without the coefficient and to 0.001. Now there is one rule, in the model, without a race coefficient.
2. *Knowledge from the future.* The adapter decided "feed or not" by the codes of the current admission, but codes are assigned at discharge. Now a code arrives with `availableAt` = discharge: in 16 MIMIC admissions where CKD is visible only from a code of this admission, the imputed level exists before discharge and is revoked when the code arrives. This is the as-of-*t* view, not an error.
3. *Order of baseline methods.* With `preAdmissionFirst` (since rev. 12 `withPreAdmission`) and `withImputed`, the model put the outpatient level before the 7-day minimum, while the expert decision Ss6 (document 07) and the reference implementation do the opposite: the 7-day minimum, then the outpatient level, then the imputed one. The model now follows the expert decision. With the main policy `min7d` this changes nothing; no run of the package used another policy.

**Checked.**
- Validator — 0 errors in both configurations. MIMIC sample: the values of `baselineImputed` matched those the adapter computed before, up to its rounding.
- Full run of `repro/run.sh` (28 November). Four numbers changed, all explained:
  - `RuleSource` 57 → 58 — the new rule;
  - counterfactuals — differences 852 → 874, all 874 traceable to the changed record; the +22 are `ckdSign` and `baselineImputed` (11 each) in variants where the outpatient creatinine changes;
  - Ph2 — moments checked 22,621 → 22,656: the diagnosis records added availability moments (discharges); still 0 differences.
  - The fingerprint differed only in the new properties (`age`, `sex`, `ckdSign`, `baselineImputed`, its `Delete` revocations) and in the diagnosis records; not one clinical property; with the same final state, the history matched in all sets. The fingerprint and `expected.json` were re-captured.
- A run with the policy `withImputed` — the imputed rule at work — against the reference implementation with the same policy:
  - baseline for each observation: the model and the reference implementation have an imputed level for 88 observations in train and 59 in MIMIC, and the values matched (relative difference < 10⁻⁶); one observation per set has creatinine exactly at the admission time, the reference implementation treats it as history and infers no level (the earlier convention on the admission boundary);
  - maximum stage: train — 194 of 200 (with `min7d` — 200), MIMIC — 253 of 257 (with `min7d` — 256). All differences were analysed:
    - within an episode, the reference implementation assesses later creatinines against the episode's baseline (`episode`), the model against the 7-day minimum of each observation. With `min7d` this does not show: the 7-day minimum captures a value from before the episode; with the imputed level there is no value before the episode. A difference of definitions — 6 patients in train, 1 in MIMIC;
    - 11 MIMIC admissions — CKD is visible only from a code at discharge: with what was known at *t* the model relied on the imputed level, the case was born and is irreversible (T16, F13), while the reference implementation's final stage takes the code into account;
    - 1 — an earlier difference that is present with `min7d` too (M24540843).

**Not done.** Assessing later creatinines of an episode against the episode's baseline, as the reference implementation does, is a separate decision (it does not affect the main policy). Hourly urine output stays in the adapter. The English translations of documents 21 and 22 (`docs/`) do not contain this section yet. *(Translator's note: they do now — this section and the related changes in document 22 were added on 7 December 2026.)*

```bash
node replayer/replay.cjs --jobs 6 --stream out/repro/gen/stream_train.jsonl --set baselinePolicy=withImputed --out out/mdrd/train-wi
reference/.venv/bin/python -m reference --stream out/repro/gen/stream_train.jsonl --variant prospective --policy withImputed --out out/mdrd/ref-train-wi
node eval/reference.cjs out/mdrd/train-wi out/mdrd/ref-train-wi
```

### 10.1. Refinements after the check (rev. 12, 28 November)

- **Policy renamed: `preAdmissionFirst` → `withPreAdmission`.** After item 3 the outpatient level comes after `min7d`, not first, and the old name said the opposite. The rename is in the model, the reference implementation (`--policy`), the tests and the READMEs of the replayer and the reference implementation. In historical documents (02, 03, 07) and in old model versions (`bench/models/`, `probe/`) the name is left as it was.
- **`ckdSign` split into two properties.** `ckdSign` is only code N18 / 585. `scrBeforeAdmission` is creatinine before admission: not a sign of CKD but a measured history, with which the imputed level is not applied, per the expert's edit V.3 (1). `baselineImputed` checks both. The values of `baselineImputed` do not change; `ckdSign` changes value where there is creatinine before admission but no code. The reference implementation is split the same way (`ckd_sign`, `scr_before_admission`), a test was added — 40 tests, passing.
- **Role of the rule under the main policy.** With `min7d` the imputed level is used by no inference — neither before v2.15 nor after. The breach of the boundary "script = infrastructure" concerned only the sensitivity policy `withImputed`; it did not touch the main results. The row of the table above ("the model relies on it") should be read this way.
- **T16 with `withImputed`.** 11 MIMIC admissions with CKD coded only at discharge are one more case of irreversible birth (document 22, Sec. 10.5). If the paper has a `withImputed` run, this number goes into the limitations.
- **Independence of the reference implementation.** The formula in the model and in the reference implementation was written by one session in one change, with the same constants. Matching values check that the two implementations are the same, not that the formula is right; the formula was checked against KDIGO 2.1.2 and against the adapter's earlier computation.
- **Empty `Cause` of `ckdSign`.** The first full run after the split gave one discrepancy: class 2 of the Z4 journal — 200 instead of 0. Without diagnosis records (train has none), `ckdSign` = 0 came out with an empty `Cause`: a query without candidates read nothing, and before that the grounds came from the creatinine query through `admittedAt`. Fixed by rule 20 of the specification: the rule first reads the search codes (`ckdCode10`, `ckdCode9`) from the settings, so "searched for N18 / 585 — not found" has grounds. The error was caught by the Z4 check; the validator and the reference tests do not see it.
- **Full run after the fix** (`repro/run.sh`, 28 November): «Расхождений с ожидаемым нет» ("no discrepancies with the expected"), `expected.json` does not change. The fingerprint differed only in `ckdSign` and `scrBeforeAdmission` in all eight sets; with the same final state the history matched everywhere; the fingerprint was re-captured.
