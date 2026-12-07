# Executable ontology on a complex temporal task: the disease course in BSL / boldsea

This repository is a test of whether executable ontologies — on the example of the boldsea system — apply to a complex temporal task usually addressed with specialized software. **boldsea** is an event-based engine that interprets executable models of business logic written in the declarative language **BSL** (boldsea Semantic Language). The task comes from clinical practice and was chosen for its complexity and formal verifiability: from a stream of records that arrive late, the system must recognize two diseases and the link between them, revising conclusions it has already made. All requirements are implemented in BSL models without domain-specific operators and without an external solver. The results were verified on the open MIMIC-IV Demo dataset and on synthetic patient histories. The models, scripts and checks were written by LLM agents. This is an engineering study: it assesses the expressiveness of BSL and whether the requirements can be met on real data streams, not the clinical validity of the diagnoses.

**Event.** The unit of record in boldsea is an event `Base: Type: Value` with metadata: who recorded it (`Actor`), according to which model (`Model`), on the basis of which events (`Cause`), and when (`Date`). The event graph is append-only: every change of state, including the retraction of a value, is written as a new event.

## The task

Three interrelated clinical models are executed over the stream of records in the order in which the records became available:

- **A: acute kidney injury (AKI)** by the KDIGO criteria — episodes, stages and boundaries; several episodes per admission are possible;
- **B: sepsis** by the Sepsis-3 criteria — whether sepsis has occurred and the time of its onset;
- **C: sepsis-associated AKI (SA-AKI)** by ADQI 2023 — reads only the outputs of A and B, selects the AKI episode linked to the onset of sepsis and assigns it to a category: "early" (up to 48 h) or "late" (over 48 h and up to 7 days).

![Flows of input records and conclusions between the three models.](docs/figures/model-inputs.png)

*Arrows show the transfer of data. Primary measurements go directly to models A and B. Model B additionally reads the episodes of model A. Model C reads only the outputs of models A and B.*

Every record has two timestamps: when the observation was made and when it reached the system. The main difficulty is not the calculation over a complete history but behavior over time: what follows from the data known now; what answer the system gave at a given moment in the past; and what exactly changed, and why, when a late record arrived.

## Six requirements

| No. | Requirement | Observable criterion |
| :---- | :---- | :---- |
| R1 | **Revision on late data.** A record about the past arrives after a conclusion has been made; dependent conclusions are revised without a restart. | It is visible which derived values were changed or retracted and which versions preceded them. |
| R2 | **Justifications of a conclusion.** Each version of a conclusion retains an explicit data link to the records from which it was derived. | From a changed value, a path can be traced to the known change in the input data. |
| R3 | **"Unknown" ≠ "no".** A lack of data is distinguished from a negative result; a negative conclusion is formed when the waiting window expires, even if no new data arrive. | The statuses "open" (pending), "not assessable" and "criterion not met" differ wherever the rule specifies. |
| R4 | **State known at time *t*.** Conclusions can be obtained as they were in the past, including those revised later. | An as-of slice of the log coincides with a separate execution stopped at time *t*. |
| R5 | **Several time scales.** Intervals are computed in observation time; a record affects conclusions from the moment it arrives. | Until the record arrives the conclusion stays as it was; after arrival it is recomputed using the record's observation time. |
| R6 | **Linked models.** Several models read shared records; the conclusion of one is the input of another; a revision passes across the model boundary. | Correcting a date in one model changes a category in another. |

Taken separately, none of these requirements is new. The difficulty is that they must hold together, in one system: otherwise a revised conclusion loses either its history or its justifications.

## How BSL meets them

| No. | What is written in the model | What the engine does | What is outside BSL |
| :---- | :---- | :---- | :---- |
| R1 | A `SetValue` rule that refers to the values it needs. Neither late arrival nor recomputation is described in the rule. | Tracks dependencies, recomputes the affected expressions, writes the new version, retracts the previous one. | — |
| R2 | Nothing beyond the rule itself; two modeling techniques make the justifications complete. | Fills `Cause` with the events the expression has read. | A program that reads the chain of justifications from the log. |
| R3 | Status as an explicit value: "found / not found", "met / not met / open"; comparison of the latest clock tick with the window boundary. | Three-valued logic of expressions; retraction of a conclusion on "unknown"; recomputation when a new clock tick appears. | The replayer writes clock-tick events to the graph. |
| R4 | Nothing. | Keeps all versions and retraction events in the log. | The replayer marks the operation number of each write and retraction; an external filter (about 100 lines) selects the events in effect at time *t*. |
| R5 | The two times are ordinary properties of a record; the invariant between them is a `ValueCondition`; current time is represented by clock-tick events. | Date arithmetic in expressions. The current version has no built-in temporal facilities. | The replayer feeds records in order of availability. |
| R6 | A rule of model C reads the events written by models A and B like any others. | The same dependencies and recomputation; model boundaries do not exist for the engine. | — |

In all six rows the same general mechanisms are at work: expression dependencies, event versions, `Cause`, three-valued logic. The engine has no mechanisms that are specifically temporal, medical or tied to this task. The BSL models hold the whole path from a prepared record to the conclusions in 466 lines of rules (145 `SetValue` rules); the adapter, the replayer and the log readers contain no inference rules.

![The interface of a boldsea node: lists and a case card on the left, the BSL editor and the event graph monitor on the right.](docs/figures/admin-panel.png)

*The interface of the boldsea engine with the models and MIMIC-IV Demo data loaded and the administration panel open: lists and a sepsis case card on the left, the BSL editor and the event graph monitor on the right.*

## Results

257 admissions of 98 patients from MIMIC-IV Demo (18 of 275 excluded by criteria fixed in advance) and synthetic patient histories in which individual records can be changed while the rest stay the same.

| Requirement | Experiment | Result |
| :---- | :---- | :---- |
| R4 | 200 time points in 20 admissions: an as-of slice of the full log compared with a run stopped at the same moment. | The sets of recorded and active events coincide in 200 of 200. At six points the slice returned a conclusion that was revised later. |
| R2 | 48 variants of 30 synthetic patient histories with a known correction of one to three records. | All 874 property differences are linked through their justifications to at least one changed record. |
| R1, R6 | 36 pairs with one record delayed and the rest unchanged. | The sepsis onset date (model B) shifted in 32 pairs. 12 replacements of derived values refer to the new date: two immediate changes of category, seven window closures on a clock tick, three status transitions. |
| R3 | The "not assessable" statuses of model B compared with a reference calculation that follows the *mimic-code* conventions. | Of 72 conclusions "not assessable", 56 belong to cases with no positive result in the reference calculation, which does not distinguish a lack of data from a negative answer. |
| R5 | A run of model A on 257 admissions with artificial delays of up to a day. | Depending on the delay scenario, the final outcome changed in 3 to 23 of the 257 admissions (a limitation). |
| Structure | The graph of justifications of each of the 257 admissions. | All references resolved; there are no cycles. |
| Domain calculation | BSL compared with an independent Python calculation on 200 synthetic patient histories. | Maximum stage and number of episodes coincided in 200 of 200; the time of the first transition differs by no more than 0.62 h. |

## Compared with SQL and Python implementations

|  | BSL | SQL definitions (*mimic-code*) | Bitemporal table in Python |
| :---- | :---- | :---- | :---- |
| Mode | As records arrive | Over the complete, finished history | As records arrive |
| Recomputation on a late record (R1) | The engine, from rule dependencies | Not supported: the full query must be re-run | Application code explicitly specifies what to recompute |
| Justifications of a version (R2) | `Cause`, filled in by the engine | None | Written by the program |
| "Unknown" ≠ "no" (R3) | Status in the rule | Absence of data yields "no" | Has to be programmed |
| Previous answer (R4) | The log and an external filter | None | A table of versions |
| A second model built on the outputs of the first (R6) | One more rule | One more query over the complete history | Not implemented |

**Limitations.** No built-in temporal facilities in the current engine version (clock ticks and as-of reading are external); completeness of justifications is not guaranteed by the engine; current conclusions can depend on the arrival order of records (3 to 23 of 257 admissions under delays); a comparison with a missing field silently yields "unknown"; roughly an order of magnitude more execution time than a specialized program (305 s for 257 admissions with six workers).

## About this project

*The rest of this README is translated from the Russian original, which is not published in this repository.*

The original PoC framing: inferences about the course of a disease (case, stage, transition, revision, "not assessable") are events in a graph, with grounds (`Cause`), an actor and a time. Two models run on shared observations — acute kidney injury (AKI, KDIGO) and sepsis (Sepsis-3) — plus an SA-AKI model over their inferences. Data: a synthetic generator and the MIMIC-IV Clinical Database Demo 2.2.

**Goal of the PoC** (decision of 6 November 2026): the architecture of analysis in BSL and its optimisation. Clinical accuracy and review by a clinician are deferred.

**Status as of 26 November 2026:** the technical PoC is ready for finalisation. Claims Z1–Z10 and K1–K9 are confirmed, and the reproduction package runs with no discrepancies. What is left and what is not shown — [document 22](docs/22-readiness-audit-and-progress-report.md).

**Language.** The project was carried out and documented in Russian; `docs/` holds the English translations. Terms, label prefixes and the numbering of documents are fixed in the [glossary](docs/00-glossary.md). The code and the check output still print Cyrillic labels (З1, К5 …); the glossary maps them to the Latin ones (Z1, K5 …).

### Where to start reading

| Need | Document |
| --- | --- |
| Status, progress, problems, open questions | [document 22](docs/22-readiness-audit-and-progress-report.md) |
| Concept | [document 01](docs/01-concept.md) |
| Stage 1 results and claims | [document 12](docs/12-stage-1-claims.md), [13](docs/13-stage-1-results-and-debts.md) |
| Stage 2 results and claims | [document 15](docs/15-stage-2-claims.md), [16](docs/16-stage-2-results.md) |
| Engine decisions, speed | [document 21](docs/21-engine-decisions.md) |
| Demonstration (snapshot on AKI v2.9) | [document 19](docs/19-demonstration.md) |
| Terms and labels | [glossary](docs/00-glossary.md) |

Documents 02–11 are the early implementation concept and the step 0 check; documents 03 and 14 are the stage plans (archive).

### Contents

| Directory | What |
| --- | --- |
| `model/` | Models in BSL: AKI v2.15, sepsis v1.5, SA-AKI v1.1; validator `validate.cjs` |
| `generator/` | Generator of synthetic histories (`SPEC.md` is for the generator side only: "knowledge firewall") |
| `adapter/` | MIMIC-IV demo → canonical stream |
| `replayer/` | Replayer: in-memory engine, feed in availability-time order |
| `eval/` | Claim checks, export of the `Cause` chain (`chain.cjs`) |
| `reference/` | Independent reference implementations: KDIGO, mimic-code in DuckDB, Sepsis-3, bitemporal store |
| `bench/` | Speed measurements on short sets, and fingerprints |
| `repro/` | One-command reproduction package |
| `probe/` | Engine probes |
| `stand/` | Build of the kit for the boldsea stand (loaded into the stand's live graph and checked, as reported by the owner on 26 November) |

### Reproduction

Required: the `boldsea.loc` engine with its packages built, next to the project or at `BOLDSEA_ROOT`; MIMIC-IV demo 2.2; Python environments (see [repro/README.md](repro/README.md)).

```bash
sh repro/run.sh
```

A full run takes about 21 min with 6 processes. The result is `out/repro/summary.md`: the value of each claim, the expected value, ✓ / ✗.

### Language specification

`BSL-Spec-LLM.md` and the other BSL specifications are maintained in the engine repository: `boldsea.loc/docs/specs/`. This project holds no copy.

### Limitations

No review by a clinician; no `RuleSource` has been accepted by an expert; the data are synthetic plus 100 demo patients. The full list is in Sec. 7 of [document 22](docs/22-readiness-audit-and-progress-report.md).

### Data, engine and licence

- **MIMIC-IV demo** is not included. Download the MIMIC-IV Clinical Database Demo 2.2 from [PhysioNet](https://physionet.org/content/mimic-iv-demo/2.2/) into `data/` (see [adapter/README.md](adapter/README.md)). The only MIMIC-derived files in the repository are the short benchmark streams `bench/data/mimic-s.jsonl` and `bench/data/mimic-long.jsonl`, built from the demo by `adapter/mimic_demo.py`; the demo is distributed under the Open Data Commons Open Database License (ODbL) v1.0, and these files are subject to it.
- **The boldsea engine** (`boldsea.loc`) is a separate repository and is not included; running the models requires it.
- **Licence.** The code and the documents are under the [MIT License](LICENSE). The MIMIC-derived files `bench/data/mimic-*.jsonl` stay under ODbL v1.0 (see above); the boldsea engine is not covered.
