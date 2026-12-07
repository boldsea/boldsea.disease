# Article plan and agent tasks

*Translated from the Russian original, which is not published in this repository.*

*The frame of the article on the PoC results, its structure and materials; four agent tasks that collect these materials*

Revision 5 · 29 November 2026 (in revision 5: the owner's refinement of the frame on 29 November: the goal is to present boldsea as a universal semantic workflow engine; the development of the language during the PoC is not "rework for the task"; execution is provided by the language; the term "determinism" is not used; the article skeleton; Sec. 1, 2, 3, 5, 7, 10; in revision 2: Sv1 done, model versions and numbers taken from the run of AKI v2.14, sepsis v1.5, SA-AKI v1.1; in revision 3: results of tasks Aa1–Aa4, Sec. 9, and the corrections they led to in Sec. 2–4; in revision 4: a shift of emphasis by the owner's decision: the novelty is in the generality of the language, not in the combination of temporal properties; Sec. 1, 2, 3, 7, 9) · to [22-readiness-audit-and-progress-report.md](22-readiness-audit-and-progress-report.md) (Sec. 10), [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md) (Sec. 7), `info/Статья заявка «Течение заболевания» план и тезисы.md` (the plan of 29 October; this document replaces it as to frame and structure)

---

## 1. Frame (owner's decision, 26–27 November)

- **The project is an engineering project, not a medical one.** The PoC was conceived and carried out as a technological one. Main results:
  1. a check of what BSL can do on a real task;
  2. the development of the language and the engine: new standard operators and execution optimisation that this task required.
- **At the centre of the article:**
  - the problem of processing temporal data;
  - a solution based on event semantics and executable ontologies;
  - the BSL and engine capabilities needed for the implementation;
  - comparison with existing solutions.
- **The use of LLMs** at all stages: concept, models, accuracy-check scripts, run, interface. Since 29 November this is a thread running through the whole article, not a separate topic (below).
- **The goal of the PoC is not one more tool for event-stream analysis**, nor beating such tools in a comparison (refinement of 27 November). The goal is to show that in the semantic language BSL, executed by an event-driven workflow engine, a hard task can be modelled without special tuning or adaptation to the domain. boldsea / BSL has no properties beyond implementing an event-driven dataflow architecture. The novelty is that this language describes both the AKI course and solutions from arbitrary domains (`~/boldsea-stand/applications`).
- **Refinement of 29 November:**
  - **The goal of the article** is to present boldsea as a universal semantic workflow engine. The PoC is a hard test of universality on real data, not the subject of the article.
  - **The development of the language and the engine during the PoC is not "rework for the task".** The PoC tasks required extending the list of the language's standard operators and optimising the engine's performance. This happens with almost every new application. The outcome is not only the PoC implementation but also the development of BSL and the engine. Each new function took no more than a few hours: stating the task and one LLM-agent session. Do not use the words "rework for the task" or "fitting".
  - **Execution is provided by the language.** BSL has two components: (1) semantic primitives, from which the engine builds the dependency graph (DAG) and executes the model as dataflow; (2) expression operators, ordinary operations on data. The event graph is not an Event Sourcing log processed by external code. Specification: `docs/BSL-Spec-LLM.md`.
  - **LLMs are a through-line.** Semantics gains new significance thanks to LLMs in two roles: an LLM can write a semantic model, and an LLM needs a semantic model to work: to read, check and explain the result.
  - **The term "determinism" is not used.** Clarifying its meaning would draw attention to itself. The behaviour of a temporal system depends on the order in which events arrive, but that does not make it non-deterministic. Arrival-order dependence (T16) stays in the results and the limitations as a property of the models.
  - **Code.** More than one code fragment per capability: for a semantic audience code is telling.
  - **Order of work:** first the text in Russian, then the translation; an arXiv preprint aimed at a semantic audience. Skeleton: `Статья-черновик.md` (article draft; Sec. 10).
- **Main strength:** the models work with real data and produce a verifiable result. These are not fragmentary demos.
- **Medical audience:** one section, not the main topic.
- **The statement on LLMs and data** is written by the owner (document 22, Sec. 10.4).
- **The engine is available only locally for now.** The next task is online access and a short demo set with a run of under a minute (Sec. 7).

The plan of 29 October (kappa on a MIMIC cohort, the "LLM + expert" protocol, a review by a clinician) is the next, medical piece of work. This article takes from it only the table of predecessors, the wording traps and the list of mandatory caveats.

## 2. Thesis and contribution

**Thesis.** A hard temporal task on real data can be modelled in a general semantic language without tuning the engine to the domain. The task is the disease course from clinical records. The language is BSL, executed by the event-driven workflow engine boldsea.

- **The engine has no mechanisms "for medicine" or "for temporal data".** It implements only an event-driven dataflow architecture: event (Base / Type / Value / Cause / Actor), model, condition, computation.
- **Execution is provided by the language** (refinement of 29 November, Sec. 1): BSL primitives define the dependency graph and dataflow execution, expression operators are operations on data.
- **Temporal properties are consequences of the architecture.** An inference is an event of the same graph as the data: with grounds (`Cause`), an actor and a time. Therefore the following come out as properties of the graph:
  - late and revised results;
  - inference from absence of data;
  - the view "what was known at time *t*";
  - the grounds of every inference;
  - several models over the same data.
- **The same language and the same engine execute applications from other domains:**
  - approval and sales processes;
  - an auction, a kanban board, a messenger;
  - a family office, a contract portfolio, decision review;
  - a demo of the Palantir ontology;
  - agent benchmarks (τ-bench, CRMArena-Pro, DABstep).

  Source: the stand catalogue `~/boldsea-stand/applications/CATALOG.md`.

**Where the novelty is and where it is not.**
- The novelty is not in a single temporal property. Each of T1–T6 is already solved somewhere, often more maturely (Aa2).
- The novelty is not that boldsea is the best tool for event streams. The article does compare it with such tools, but the goal is different: not to beat them, but to show that the same requirements are met without specialisation.
- The novelty is that a general language withstands a task for which special systems are usually built: KBTA, CEP, bitemporal stores, phenotype libraries. The models are checked on real data.

**What has to be shown for the thesis to hold:**
- **All medical knowledge lies in the BSL models.** Check of 27 November: in the engine sources (`boldsea.loc/packages`, without `node_modules`, `dist` and frontend builds) medical terms (KDIGO, sepsis, creatinine, SOFA, MIMIC, patient) occur only in tests. This is the word `Patient` as a concept name in test fixtures (`domain-tail`, `node-api`) and in an axis-check expression (`axis-check`); there is no logic for medicine.
- **The language has no domain either.** Check of 27 November against the specification `docs/BSL-Spec-LLM.md`; the copy matches `boldsea.loc/docs/specs/BSL-Spec-LLM.md`:
  - **Size:** 2245 lines.
  - **Concepts:** event, property (attribute, relation, act), actor, concept, model, condition, permissions, expressions with three-valued logic, queries, dictionary and application.
  - **Modelling method (Part II):** described on processes: rules of the process model, BPMN → BSL. Examples are people, organisations, requests.
  - **Time:** the only temporal function is `Seq`, the observed order of the graph's facts. There is no date arithmetic, no value-change functions, no "windows". Time in the disease models is ordinary properties and expressions.
  - **Aggregates:** `MinBy` / `MaxBy` / `Median` are described as general collection aggregates.
  - **Medical traces: two examples, both came from the PoC:**
    - a batch with a named actor (`AKICase`, `patient`, `physician`; Sec. 4, "Imperative Actions", the example for D-201);
    - the string `Concat("AKI", " #", "1")` in the rule about `#` (Sec. 5).

    They should be replaced with neutral examples: Sv13.
- **The development of the language and the engine during the PoC is general, not medical** (refinement of 29 November). The PoC tasks required new standard operators (`MinBy` / `MaxBy` / `Median`, `Let`, `IsDeleted`, the batch-row actor) and execution optimisation, as with almost every new application. The new operators went into the general specification. Each function took hours: for example, the session for package A took 0.4 h of active time (Aa3, Sec. 7.1). In the article: one paragraph without the evolution table (skeleton, Sec. 3.6; [to decide] whether it is needed). The Aa1 table, Sec. 2, is material for answering a reviewer.
- **Applications from other domains run on the engine after the PoC** (Sv12; per the owner's report of 29 November, checked). This is a direct check of the engine's generality.
- **The domain wrapping outside the engine is named explicitly.** The MIMIC → events adapter (`adapter/mimic_demo.py`, Python) and the replayer (`replayer/`, JS) are project code, not BSL. This is the boundary of the thesis: the model is in BSL, data loading is not.
  - **What was moved into the model (AKI v2.15, 28 November, `ff866f3`):** the imputed baseline (MDRD) and the CKD sign. The adapter supplies age, sex and ICD codes as data.
  - **What remained in the adapter as of 29 November.** Domain rules, not only format conversion:
    - exclusion of admissions with ESRD: by a set of ICD codes and by the rule "RRT in the first 24 h without a preceding KDIGO creatinine rise", `creatinine_rise_before`;
    - distribution of urine output by hour (`hourly_uo`);
    - determination of the culture result (positive / negative);
    - FiO₂ normalisation.

    FiO₂ normalisation and age recalculation are interface. Cohort selection and the creatinine rise are clinical logic outside BSL. The owner's decision of 29 November: leave the code alone, but name all of this explicitly (Sv14):
    - cohort selection as the study protocol;
    - hourly urine output and the culture result as data preprocessing.

    This is not the main process that the BSL models carry out. The goal of the project is to check that BSL works on a hard task, not to replace existing solutions.

**Contribution:**

1. **Generality of the language on a hard task.** Disease-course models in BSL: AKI (KDIGO), sepsis (Sepsis-3) and a model over their inferences (SA-AKI). They execute over a stream of records in availability-time order, with no look-ahead. The engine has no domain tuning; the same engine executes applications from other domains.
2. **Verifiability on real data.** Closed lists of claims with criteria: K1–K9 were fixed before the sepsis model was written; Z1–Z10 were written on 18–19 November for the AKI model, which had been run since 7 November, and checked on later runs (Aa3, Sec. 8). The paper must state this difference plainly. Independent reference implementations: a KDIGO implementation, mimic-code, a bitemporal store in Python. Counterfactual pairs. A one-command reproduction package: 54 numbers matched the expected ones.
3. **Development with LLMs.** A through-line: a semantic model is a text that an LLM writes and that both an LLM and a human can check. Roles of the LLM and the human; the knowledge firewall between the generator and the model; which LLM errors the automatic checks caught, and which check caught each.

The contribution "evolution of the language and the engine for the task" (revisions 1–4) was dropped on 29 November: the development of the language is a paragraph in the section on BSL (see above). Speed numbers, if needed, are given only as pairs in the same regime (same set, models, number of processes): the pairs "2 h → 21 min" and "2620 s → 95 s" from earlier documents compare different regimes and different models (Aa1, Sec. 5, 8).

[to decide] A possible fourth contribution: modelling patterns (search status, the "current inference + act" pair, grounds in `SetValue`, `primaryCopy`; Aa1, Sec. 3) as a domain-independent method. This is an argument for generality: the task was solved by a modelling method in a general language, not by a new engine mechanism.

**What the article does not claim:**
- that boldsea is better than specialised systems for temporal data or event streams;
- that BSL is shorter or faster than a bitemporal table: on the core it is parity, on speed the store is faster;
- that the models are clinically validated;
- that the LLM built the models "with an expert": a human expert did not take part in building them.

## 3. Structure of the article

The structure follows the skeleton `Статья-черновик.md` (article draft, 29 November). Compared with revision 4, the section on BSL comes before the comparison, the definitions after it, "What was changed during the PoC" is reduced to a paragraph, and the section for clinicians to half a page.

| No. | Section | Content | Source of material |
| --- | --- | --- | --- |
| — | Abstract | Executable ontologies; a test of a general language on the disease course from real data; verification; LLMs | — |
| 1 | Introduction | The "description / execution" gap in semantic technologies; boldsea executable ontologies; the question: does a general semantic language without domain tuning withstand a task for which special systems are built; the testing ground is the disease course, why it is hard and honest; LLMs as a through-line; three contributions | 01; arXiv 2509.09775, 2510.18040 |
| 2 | Problem | Six requirements: (T1a) data correction and (T1b) revision of inferences with history kept (Aa2, Sec. 5); (T2) grounds of an inference; (T3) inference from absence, "unknown" ≠ "no"; (T4) the as-of-*t* view; (T5) several times: occurred, noticed, available; (T6) several models over shared data, and models over inferences | 01, 12, 15 |
| 3 | boldsea and BSL | Event and graph, by reference to earlier papers; the two components of the language: execution primitives and expression operators; why this is not Event Sourcing; actors, permissions, creation modes; time in BSL (`Seq`; domain times as data); the model as events; a paragraph on the development of the language during the PoC; code fragments, including from an application in another domain | Specification `docs/BSL-Spec-LLM.md`; 2509.09775, 2510.18040; Aa1, Sec. 2; Aa3, Sec. 7.1 |
| 4 | Related work | Two classes. (a) Specialised solutions for temporal data: the "solution × T1–T6" matrix and the S / I / R scale (system / infrastructure / solver), the operational definition of the "without domain tuning" thesis. (b) General platforms for modelling domains and processes | `Р4-Сравнение-черновик.md` (R4, comparison draft): class (b) is Palantir, Camunda, Event Sourcing / CQRS; Datalog and dataflow are in class (a); low-code was not included; **Task Aa2** |
| 5 | Definitions | Record, case, episode, inference, revision, basis, search status, three times, the as-of-*t* view, model over inferences | 01, 02, 21 |
| 6 | Models | AKI, sepsis, SA-AKI: design, size, links through shared observations; code fragments; modelling patterns ([to decide]: a subsection or a contribution) | **Task Aa1** (sizes, patterns), `model/`, Sv5 |
| 7 | Same language, other domains | Stand applications from other domains on the same engine: an "application × domain × BSL size × language constructs" table; constructs shared with the disease models; the result of Sv12 | Sv12, `~/boldsea-stand/applications/CATALOG.md` |
| 8 | Verification | Method: claims with criteria (for stage 2 — before the run, for stage 1 — after the first runs), reference implementations, counterfactuals, permutations, fingerprints, reproduction package; data (generator, MIMIC-IV demo) | 12, 15, 22, Sec. 9, `repro/` |
| 9 | Results | 5–6 claims with numbers (selection: Sec. 4 below); comparison with the bitemporal store | 22, Sec. 9; **Task Aa1** |
| 10 | Development with LLM | The two roles of semantics for LLMs; roles and human decisions; the knowledge firewall; defects and who found them; the LLM in the expert role; disclosure | **Task Aa3**; R4, Sec. 4.5 |
| 11 | What it shows clinicians | Half a page or a box: K5, K6, propagation of a revision in SA-AKI; no clinical claims | **Task Aa4** |
| 12 | Limitations | Per document 22, Sec. 10.5 | 22 |
| 13 | Availability | Code of the models, checks and adapter; access to the engine (online or a video, by publication); short demo set; data licences | — |
| 14 | Conclusion | 3–4 sentences | — |

## 4. Results in the article

From the 19 claims and Ph2, Ph9, select 5–6, one per requirement. Each gets one number and one figure or table.

| Requirement | Claim | Number (reproduction package, `repro/expected.json`, AKI v2.15, commit `ff866f3`) | Figure / table |
| --- | --- | --- | --- |
| T1 late data, revision | Z2, Z6 | 874 differences in the counterfactuals, all traceable to the changed record | Case timeline: late test, revision, `Cause` chain |
| T2 grounds | Z4 | Class 1: 0, class 2: 0 for AKI; class 3: 109, by the reading rule | The same timeline |
| T3 "unknown" ≠ "no" | K6 | 79 of 87 sepsis inferences rest on the "baseline zero" assumption; 56 suspicions in the ICU: reference implementation "no", model "not assessable" | Sepsis inferences by grounds |
| T4 as-of-*t* view | K4, Ph2 | 200 views with no differences; the bitemporal store matched at 22 656 time points | Cost table: BSL, recomputation, bitemporal store: lines and time |
| T5 several times | K5 | Median recognition delay 9.9 h, contribution of availability 0.0 h | Delay distribution |
| T6 models over shared data and over inferences | K1, K2, Ph9 | Non-interference 0; SA-AKI: on revision of sepsis onset, 32 SA-AKI revised 12 times | Propagation of a revision sepsis → SA-AKI |
| Independence from arrival order | T1 (document 22, Sec. 7), T16 | On real MIMIC delays (shift up to 24 h), after T14 only the split into episodes and the set of cases differ: 3 of 257 admissions; recorded in the limitations | Table |
| Agreement with reference implementations | Z9, K8 | Maximum stage 200 of 200; sepsis: matched 56, model only 31, reference implementation only 0 | Table |

Numbers are from `repro/expected.json` on AKI v2.15, sepsis v1.5, SA-AKI v1.1 (commit `ff866f3`, full run of 28 November). Compared with v2.14 (commit `8917685`), these changed:
- inferences with `RuleSource`: 57 → 58;
- counterfactuals: 852 → 874;
- bitemporal store, time points cross-checked: 22 621 → 22 656.

Summary of the run of 28 November: [repro/runs/2026-11-28-ff866f3/summary.md](../repro/runs/2026-11-28-ff866f3/summary.md): 53 rows ✓; the fingerprint row was not counted, see the footnote in [repro/runs/README.md](../repro/runs/README.md). Compared with the run of 26 November (document 22, Sec. 9), only the number of SA-AKI revisions changed: 9 → 12, because the status condition went into `Cause` (T15).

## 5. Venue

Decided on 29 November: an arXiv preprint aimed at a semantic audience; the text first in Russian, then a translation. Further venues are the owner's decision; check deadlines and requirements on the venues' websites.

- **First an arXiv preprint**, cs.AI (primary), cross-listed to cs.DB and cs.SE.
- **Then by emphasis:**
  - knowledge engineering and executable ontologies: "in-use" / "resource" tracks of conferences on semantic technologies and knowledge engineering;
  - development with LLMs: workshops on AI in software engineering;
  - medical informatics: a short paper with the emphasis on Sec. 11.

## 6. Agent tasks

The four tasks are independent and can run in parallel. Each is a self-contained description: the agent needs only it and the files named. The results are merged into the article text per Sec. 3.

### 6.0. General rules for all tasks

- **Working copy:** `boldsea.disease`; engine: `boldsea.loc` next to it. Do not change code; only read and run checks.
- **Result:** files in `docs/article/` (create the directory). Language: Russian; terms per the glossary in Sec. 8, with the English term in parentheses at first use.
- **A fact comes with a source:** document and section, file and line, commit or URL. What could not be checked is marked "not checked".
- **Knowledge firewall:** do not read the generator's code, parameters and class shares (`generator/`, except `generator/review/` and counting lines and files), and do not disclose the stages and cases of the tune / test sets.
- **MIMIC data:** do not copy out patient records; aggregates and admission identifiers already given in the project documents are allowed.
- **Privacy:** the owner's name, email and other personal data do not go into requests to external services. Search queries contain only general terms and technology names.
- **No commit.** The owner commits.
- **At the end:** a short report: what was done, what failed, which facts are in doubt.

### 6.1. Task Aa1. Collecting project data

**Goal.** One checked file of facts on which Sec. 6–9 of the article rest. It contains no numbers "from memory".

**Inputs:**
- documents `docs/01`–`22`;
- `git log` of both repositories (the project since 6 November; the engine: commits, tickets T-4xx and decisions D-1xx / D-2xx over the PoC period);
- `repro/expected.json`, `repro/fingerprint.json` (with `engineCommit` / `engineHead`, T6), `summary.md` of the latest run;
- `model/`, `eval/`, `reference/`, `adapter/`, `replayer/`, `bench/`.

**What to do:**

1. **Chronology** by day: stage, model versions, key decisions (who made them: the owner, or on an agent's proposal), commits. From 4 to 6 November, before git, from the documents.
2. **Table of the evolution of the language and engine:** need of the task → proposal (documents 05, 20) → decision (06, 21) → what was changed (engine ticket or commit) → measured effect → document. At least: `Let`, `MinBy` / `MaxBy` / `Median`, packages A, B, C, T-435, T-438, T-490–T-492, `IsDeleted` (D-203), the `registry` actor (D-201), Ye5, [O2], T14, T15, T6 (build commit in the fingerprint), validator rule 11. Separately: what was proposed and not done (Ye1b, Ye6, Ye8 and others), and why.
3. **Modelling patterns** found in the PoC: search status, the "current inference + act" pair, grounds in `SetValue`, `primaryCopy`. For each: problem, solution, where it is applied.
4. **Sizes:**
   - BSL lines without comments, by model and file;
   - number of rules and properties;
   - script lines by component (`eval`, `reference`, `adapter`, `replayer`, `bench`, `repro`; `generator`: count only);
   - number of model revisions (AKI v2.1 → v2.14, sepsis v1 → v1.5, SA-AKI v1 → v1.1).
5. **Speed history:** all measurements with date, engine and model versions, data set and number of processes.
6. **Current claim numbers** per `repro/expected.json` (AKI v2.14, sepsis v1.5, SA-AKI v1.1), with source. Separately: numbers from earlier documents that are out of date, marked with their version.
7. **Comparison with the store:** lines and time of BSL, the Python recomputation and the bitemporal store, per `reference/sepsis/EFFORT.md` and `README.md`.

**Result:** `docs/article/А1-Факты-проекта.md` (Aa1, project facts). Sections correspond to items 1–7, tables with a "source" column.

**Done when** every number has a source, and discrepancies between documents are listed separately, without trying to choose the "right" number.

### 6.2. Task Aa2. Comparison with existing solutions

**Goal.** The "Related work" section and the "solution × requirement" matrix, checked against primary sources.

**Inputs:**
- Sec. 3 of this document (requirements T1–T6);
- document 01;
- the table of predecessors in `info/Статья заявка «Течение заболевания» план и тезисы.md`;
- `info/The Disease Course as an Object in Its Own Right.md`;
- previous boldsea publications (arXiv 2509.09775).
- Web access is needed.

**Classes and examples** (the list is not exhaustive; add anything important that is missing):

| Class | Examples |
| --- | --- |
| Stream processing, event time and late data | Dataflow Model (Akidau et al., 2015), Apache Flink, Kafka Streams |
| Incremental update of inferences | Differential dataflow (McSherry et al.), DDlog, Soufflé, incremental views |
| Data provenance | Provenance semirings (Green et al., 2007), W3C PROV |
| Bitemporal data | Snodgrass; SQL:2011; XTDB and similar |
| Rules and complex events | Drools, CEP (Esper, Flink CEP) |
| Event logic and temporal graphs | Event Calculus (Kowalski, Sergot), temporal knowledge graphs |
| Rules in semantic technologies | SWRL, SHACL Rules, RDF streams (RSP) |
| Medical | KBTA / RÉSUMÉ (Shahar), Arden Syntax, GDL2, CQL / FHIR Clinical Reasoning, openEHR (Problem / Diagnosis, Task Planning), phenotype libraries (mimic-code, OHDSI, PheKB), process mining of clinical pathways |

**What to do:**

1. For each solution: what it does and how it covers T1–T6: "yes" / "partially" / "no" / "by separate engineering", with a one-sentence justification and a reference to the primary source.
2. For each class: a paragraph: what to acknowledge, how event semantics differs, **where the existing solution is better** (maturity, speed, ecosystem, standards). The last part is mandatory.
3. Separately: the closest predecessors a reviewer will stop at: bitemporal databases, Dataflow, KBTA. For each, a precise statement of the difference in 2–3 sentences.
4. Bibliography in BibTeX: only works found and checked against the primary source (publisher page, DOI, arXiv). Items marked "not checked" are not included in the BibTeX.

**Result:**
- `docs/article/А2-Сравнение.md` (Aa2, comparison): the matrix, paragraphs by class, closest predecessors;
- `docs/article/А2-библиография.bib` (Aa2, bibliography).

**Done when** every cell of the matrix has a justification and a source, and statements about other systems are not taken from memory.

### 6.3. Task Aa3. Specifics of working with LLMs

**Goal.** Factual material for the "Development with LLM" section: what the LLM did, what the human decided, where the LLM made mistakes and what caught them.

**Inputs:**
- Claude Code session logs in `~/.claude/projects/`, directories whose names contain `boldsea-disease`, `boldsea-stand` and `boldsea-loc` (`.jsonl`);
- `git log` of both repositories;
- documents `docs/01`–`22`;
- in `info/`: notes related to the process.

**What to do:**

1. **Roles by stage:** concept, models, generator, adapter, reference implementations, check scripts, run, engine changes, interface and stand, documents. For each: what the LLM did, what the human did, how checking went.
2. **Human decisions** with date and document: the change of goal on 6 November, the choice of cases, answers on the Ye questions, the article frame of 26–27 November, and others. Separately: LLM proposals that the human rejected or changed.
3. **Knowledge firewall:** how the separation of generator and model was set up, where it held, whether there were violations.
4. **Catalogue of defects introduced by the LLM.** Class, example, who or what found it: validator, structural check, reference implementation, counterfactuals, permutation, owner, another agent. Mandatory: Ye5 (GCS was never computed), [O2] and the permutation findings T14–T16, the Z4 gap, `Immutable` (M1), `MinBy` ties (M3), document inconsistencies (22, Sec. 5). The outcome is a summary table "defect class × detection method".
5. **The LLM in the expert role:** documents 07, 11, 17 and Sec. 10 of document 22: what was proposed, what was accepted and done, what was not.
6. **Work organisation:** number of sessions and parallel working copies; subagents; how context was passed on (documents as memory, summaries); what got in the way (context length, divergence of documents, reopening of settled questions).
7. **Quantitative traces**, if they can be extracted without guessing: number of sessions, their duration and dates, number of commits by role.

**Restrictions:**
- The logs contain the owner's personal data and working discussions. The result contains only facts and short quotes (up to 15 words), without name or email.
- Nothing from the logs is sent to external services.
- The knowledge firewall (Sec. 6.0) also applies when reading the generator's session logs.

**Result:** `docs/article/А3-Работа-LLM.md` (Aa3, work with LLMs).

**Done when** every item is backed by a reference to a commit, document or session (log file name and date), and the "defect class × detection method" table is filled in.

### 6.4. Task Aa4. Description of the architecture for clinicians

**Goal.** Sec. 11 of the article and a standalone text of 3–4 pages for clinicians and medical informaticians: what this architecture does with clinical data and what becomes visible from it. No code and no engine jargon.

**Inputs:**
- documents 01, 16, 17, 19, 22 (Sec. 9, 10);
- the models in `model/`: only to name the rules correctly, not to retell the code;
- an `eval/chain.cjs` chain export on a synthetic case with the current versions (AKI v2.14, sepsis v1.5, SA-AKI v1.1). Reproduction package: `repro/README.md`.

**What to do:**

1. Explain in clinical language:
   - a record as a snapshot and the course as an object;
   - three times (occurred, noticed, became available);
   - case and episode;
   - a stage transition as an event with grounds;
   - "not assessable" ≠ "no";
   - revision when a late test result arrives;
   - two models on the same observations;
   - a model over inferences (SA-AKI).
2. **One end-to-end example on a synthetic patient:** admission → late creatinine → revision of the baseline and the stage → grounds chain. Each step in a clinician's words. Take the chain from an export on the current versions, not from document 19 (it is on v2.9).
3. **What the architecture makes visible:**
   - K5: the recognition delay comes from the Sepsis-3 definition itself;
   - K6: the assumption "baseline SOFA = 0" in 79 of 87 inferences;
   - SA-AKI: a revision of sepsis changes the inference about the associated AKI.

   Wording is about what is visible, not about clinical correctness.
4. **What it does not do:** it does not diagnose earlier than the clinician, it is not clinically tested, it is not a medical device. Use the wording traps from the plan of 29 October.
5. **Descriptions of 1–2 diagrams** for an illustrator or for SVG: stream of records → models → inferences with grounds; the case timeline.
6. **Glossary** of 10–15 terms: term, explanation for a clinician, English term.

**Restrictions:** knowledge firewall (Sec. 6.0): for the example take a synthetic case from `demo/` or `generator/review/`, not from tune / test.

**Result:** `docs/article/А4-Для-врачей.md` (Aa4, for clinicians).

**Done when** the text is understandable without knowledge of BSL; every number matches document 22, Sec. 9; the example is built on the current model versions.

## 7. Related tasks (outside the article, but it needs them)

| No. | What | For what |
| --- | --- | --- |
| Sv1 | ~~T1 and T6 of document 22 (permutation on the full set, engine commit in the fingerprint)~~ — **done 26–27 November** (document 22, Sec. 7): following T1, T14 and T15 (AKI v2.14, sepsis v1.5, SA-AKI v1.1); T16 recorded in the limitations | The "PoC v1.0" tag; numbers in Sec. 4 |
| Sv2 | Online access to the engine | The "Availability" section |
| Sv3 | Short demo set: 4–5 admissions, one per property (late test and revision; counterfactual pair; sepsis + SA-AKI with propagation of revision; "not assessable" / "baseline zero"; a repeat AKI episode), run under a minute, its own expected numbers and fingerprint | Online demo and article figures; checking the online engine the same way as the local one |
| Sv4 | Licence terms of MIMIC-IV demo (ODbL): from the primary source, before publishing derived data; a public demo preferably on synthetic data | The "Availability" section |
| Sv5 | Description of the models at their current versions, replacing document 02 | Sec. 6, 7 |
| Sv6 | Statement on the use of LLMs and data | Owner (Sec. 1) |
| Sv11 | ~~Supplement to Aa2~~ — **done 28 November**, draft of Sec. 4.4 `Р4-Сравнение-черновик.md` (R4, comparison draft). Supplement to Aa2: class (b), general platforms: Palantir ontologies (the stand has the Titan demo in BSL), BPM engines (Camunda / BPMN), Datalog and dataflow systems (Differential Dataflow, Soufflé), low-code. For each: what has to be added to the platform to express the disease course with T1–T6: domain code, a separate store, an external rule engine. Sources: primary sources, as in Aa2 | Sec. 4 of the article; the thesis of Sec. 2 |
| Sv12 | Load all current applications of the stand catalogue on the engine after the PoC (build `0efd484c` or newer): reference → demo, with no failures. The catalogue checked loading on 10 November, before the engine changes made during the PoC. **Per the owner's report of 29 November, checked.** What remains is to record a protocol (build, date, result per application) so that the article can cite it; check again if needed | Sec. 7 of the article; check of the engine's generality |
| Sv13 | BSL specification (`boldsea.loc/docs/specs/BSL-Spec-LLM.md` and `.ru.md`): replace the two AKI examples with neutral ones: the batch with a named actor (Sec. 4, `AKICase` / `patient` / `physician`) and `Concat("AKI", …)` in the rule about `#` (Sec. 5). Done in the engine repository, by the owner or with the owner's consent | The thesis of Sec. 2: the language has no traces of a domain |
| Sv14 | Name in the adapter README, in the documents and in the article (Methods / Data, footnote ⁵ and the item on external code in Sec. 4.2 of the R4 draft):
- **study protocol:** exclusion of ESRD: ICD codes and early RRT without a creatinine rise;
- **data preprocessing:** hourly urine output, culture result, FiO₂ normalisation.

Do not change the code (decision of 29 November). Moving hourly urine output into BSL (6 / 12 / 24 h windows directly from the records) is a separate future task: it changes the basis of `stageUo` and needs a full regression and a new cross-check against mimic-code | The thesis of Sec. 2; Limitations |
| Sv16 | Bibliography: add `boldachev2025seo` (arXiv 2510.18040, "Subject-Event Ontology Without Global Time"); one spelling of the author's name (the preprints have Alexander / Aleksandr); check that KDIGO 2012, Singer et al. 2016, ADQI 2023 are in `А2-библиография.bib` | Sec. 3 and the bibliography |
| Sv17 | arXiv rules on disclosing the use of generative models, from the primary source; the wording of the disclosure (draft: skeleton, Sec. 10.5) | Sec. 10 of the article; Sv6 |
| Sv18 | Check protocol: a table of stand applications "BSL size × language constructs", by counting files, without reading the models | Sec. 7 of the article |
| Sv15 | ~~Summary of the full run of 28 November~~ — **done 29 November**: `repro/runs/2026-11-28-ff866f3/`. What remains is a cross-check against a re-taken fingerprint at the next run. The summary of the full run of 28 November (`ff866f3`, AKI v2.15) goes into `repro/runs/`, as for 27 November; if there is no summary, re-run | Numbers in Sec. 4 |

## 8. Glossary of terms (initial)

*The Russian column is the subject of this table and is kept as is. The English column is aligned with the project glossary, [00-glossary.md](00-glossary.md), which is binding for all English documents.*

| Русский | English |
| --- | --- |
| событийная семантика | event semantics |
| исполняемая онтология | executable ontology |
| основание (`Cause`) | grounds ("provenance" only when comparing with provenance systems) |
| актор | actor |
| время доступности | availability time |
| время наблюдения | observation time |
| срез «известно к *t*» | as-of-*t* view |
| пересмотр | revision |
| вывод из отсутствия | inference from absence |
| статус поиска | search status |
| «не оценивается» | not assessable |
| модальность основания (`basis`) | basis (observed / inferred / default) |
| модель над выводами | model over inferences |
| заявление (проверяемое) | claim |
| эталон | reference implementation |
| отпечаток состояния | state fingerprint |
| стена знаний | knowledge firewall |

## 9. Results of tasks Aa1–Aa4 (27 November)

The results are in `docs/article/` (in Russian, not translated): `А1-Факты-проекта.md` (Aa1, project facts), `А2-Сравнение.md` (Aa2, comparison) with `А2-библиография.bib` (63 entries), `А3-Работа-LLM.md` (Aa3, work with the LLM), `А4-Для-врачей.md` (Aa4, for clinicians). Below is what changes the plan.

**Run.** On 27 November, 13:11–13:33, the reproduction package was run on `e458e26` in the working copy `.claude/worktrees/project-status-analysis-2b2d7f`: all 54 rows ✓, the models match `main` (Aa1). This is a run on the code after T6. The summary has been moved: [repro/runs/2026-11-27-e458e26/summary.md](../repro/runs/2026-11-27-e458e26/summary.md) (in git) and `out/repro/` of the main copy; it is referenced in document 22, Sec. 9. Take the article's numbers from it.

**Corrections to the wording** (made in Sec. 2–4):
- criteria "before the run" — for stage 2 only;
- speed — only pairs in the same regime;
- T1 is split into data correction and revision of inferences.

**Positioning (Aa2).**
- ~~The novelty is in the combination of properties from one mechanism, not in a single property~~. Revised by the owner on 27 November (revision 4, Sec. 1, 2). That each of T1–T6 is already solved somewhere, often more maturely, is true and stays in the article. But the novelty is not in the combination of these properties; it is that a general language without domain tuning provides them. The Aa2 matrix is a check that the requirements are met, not a comparison with competitors. Class (b), general platforms, is missing: Sv11.
- KBTA / RÉSUMÉ (Shahar, 1997) is the closest predecessor, stronger than in the table of the 29 October plan: non-monotonic revision with out-of-order data (TMS), dependencies between abstractions, abstractions over abstractions, a proof of order independence for a class of functions. The difference of BSL: an inference is not deleted on revision (hence T4), and availability time is a separate axis.
- FHIR and openEHR are better at T5: the times are part of their data model, while BSL gets them from the adapter.
- Risk: Momentum (Spokoiny, Shahar) has not been checked; if it keeps a history of inferences by transaction time, the difference from KBTA narrows. Check before submission.
- Factual corrections to the plan: openEHR Task Planning is RETIRED; DDlog is archived.

**Work with the LLM (Aa3).**
- The validator catches only structural defects; order dependence was found only by permutations; the LLM repeats patterns that were already fixed (T15 repeated [O2]).
- Knowledge firewall: two formal violations, both after the models were built; three weak points not described in the documents: the brief for the generator was written by the same session that built the model; the reference implementation received agreed definitions from the model side; the LLM knows mimic-code. In the paper — under limitations.
- Volume: 26 sessions, ≈ 73 h of active time, 41 of the project's 43 commits with LLM participation.

**Text for clinicians (Aa4).**
- The example is the synthetic P0031 (generator review, train set), current versions. Among the 10 patients of the review there is no revision of a stage by a late test: the figure "timeline with revision" needs a case from Sv3 or from the counterfactuals.
- The assumption "baseline SOFA = 0" agrees with Sepsis-3 (Singer et al., JAMA 2016: with no known pre-existing organ dysfunction, the baseline SOFA is taken as zero); cite the primary source.

**New tasks:**

| No. | What | Source |
| --- | --- | --- |
| Sv7 | `eval/chain.cjs`: for the Multiple property `missing`, the header shows one value of two (P0031, at admission) — check | Aa4 |
| Sv8 | The stage 1 build `7ebc63a9`: documents 12 and 14 call it the build of 16 November, the commit is dated 18 November — sort out, as with T6 | Aa1 |
| Sv9 | The headers of documents 19, 21, 22 lag behind the text (model and engine versions); 20 discrepancies — Aa1, Sec. 8 | Aa1 |
| Sv10 | Momentum, Arden (text of the standard), C-SPARQL / RSP-QL, Drools — finish reading the primary sources; documentation versions of Flink and Kafka | Aa2, Sec. 4 |

## 10. Article skeleton (29 November)

Skeleton: `Статья-черновик.md` (article draft). The introduction and the problem statement are written as continuous text; the other sections are theses paragraph by paragraph, with places for figures, tables and code fragments and references to sources. Structure: Sec. 3 above.

**Open decisions for the owner** (marked [to decide] in the skeleton):
- the title (three options; the first, which continues the title of arXiv 2509.09775, is recommended);
- the paragraph on the development of the language during the PoC (skeleton, Sec. 3.6): keep or remove;
- modelling patterns: a subsection of Sec. 6 or a fourth contribution;
- the figure "timeline with revision": which case (from the text);
- the wording of the disclosure of LLM use and the wording on data (Sv6, Sv17).

**What is needed before the text of Sec. 6–9:** Sv5 (description of the models at their current versions), sizes on v2.15, the Sv12 protocol, Sv18.
