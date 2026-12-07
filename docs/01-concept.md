# The Disease Course as an Executable Object

*Translated from the Russian original, which is not published in this repository.*

*Conceptual description of the project and of the PoC idea*

Draft · 4 November 2026 · consolidated edition of the texts in `info/`

> **6 November 2026.** The PoC priority has been refined: first the architecture and the optimization of model execution; diagnostic accuracy is a separate task with a clinician (document 03, Sec. 1).

---

## 1. The problem

In a medical information system a disease is represented by its current state. For the clinician it is a course. The record holds the diagnosis, the latest results and the list of orders. The onset, the stages, the transitions and their grounds stay in the clinician's head and in the chronology of scattered records. The course is not an object the system can work with.

This leads to three limitations. They are common to all current systems, whatever the record standard.

1. **Assignment.** An observation goes into the patient's history, not into the history of a particular disease. The system does not know which records belong to this case, which to a concurrent process, and which to a past episode. The clinician reconstructs this at every encounter.
2. **Stage and transition.** The stage is stored as a value and overwritten on revision. What is not recorded: when the transition happened, on what grounds, and how much time passed between the appearance of the grounds and the recording of the transition.
3. **Dependence on history.** Which actions are admissible depends on what has already been done and on how the patient responded. Decision rules fire on indicators at a single point, so two patients with the same current state and different histories are indistinguishable to them.

There is a fourth consequence: **revision delay is invisible**. Suppose a result that called for a change of diagnosis sat in the record for a month before the diagnosis was changed. In a system that stores only the outcome, that month does not exist.

**Illustration.** A patient with a granuloma in a biopsy is started on anti-tuberculosis therapy without bacteriological confirmation. After eight weeks there is no response, the culture is negative, the tuberculin test is anergic. A month later sarcoidosis is documented. A record built on state keeps the outcome, sarcoidosis, and the tuberculosis becomes a corrected error. A record built on the course has one case. The morphology, the absence of response, the culture and the test are attributed to it. The transition to sarcoidosis is recorded as an event with grounds, and one can see how much time passed from the first grounds for revision to the revision itself.

## 2. What existing tools do not provide

Each class of tools covers part of the task. None makes the course an object to which events belong and relative to which transitions are inferred.

| Class | Examples | What it provides | What it does not provide |
| --- | --- | --- | --- |
| Problem-oriented record | POMR (Weed, 1968) | The problem as the axis of the record | The problem is a heading for records, not an executable object |
| Record standards | openEHR (Problem/Diagnosis, Folder), FHIR (Condition, EpisodeOfCare) | The case as a record: diagnosis, stage, dates; separation of observation time and entry time | The record is passive: membership is not computed, transitions are not inferred, grounds are not attached |
| Decision rules | GDL/GDL2, Arden Syntax, CDS Hooks, CQL | Rules over standard data | A rule fires on a snapshot and knows neither the case, nor the stage, nor the history |
| Clinical plans | Asbru, PROforma, GLIF, openEHR Task Planning | Executable plans with temporal constraints | The subject is the team's work; a plan prescribes actions rather than extracting the course from records |
| Process mining | ProM, pMineR | Trajectories from event logs | The result is statistical and retrospective: a typical path, not a particular case with grounds |
| Event formalisms | Event Calculus, temporal knowledge graphs | A formal basis for events and causality | They describe but do not execute; the actor is not part of the semantics |
| Statistical learning | Predictive models of AKI and other conditions | Prediction accuracy | The inference cannot be traced; "unknown" is not distinguished from "no"; the inference is not tied to a model version |

The root is the same for all: data and the logic that processes them are kept apart. The record stores facts; rules and plans live separately and are applied to a snapshot. The course links facts in time and therefore belongs to neither side.

## 3. Ontological basis

### 3.1. From thing to event

Object ontology asks what a disease is and answers in the categories of a thing. In OGMS (based on BFO) disease is split into four entities: *disorder*, an abnormal configuration of the organism; *disease*, a disposition to pathological processes; *disease course*, the realization of that disposition; *diagnosis*, an information entity. The disposition was needed because object ontology sees deformation in space (the configuration of components) and has to connect it to time somehow. The disease itself is then not observable: realizations are observed, and the disposition is postulated.

Event ontology (the basis of boldsea) asks differently: what happened, and how is it conditioned by what came before? The base primitive is the act: an actor performs it on an individual, and the act is recorded as an event. Relations and states are derived ("semantic sugar"): acts produce them, and acts also cancel them. Classification is separated from activity and serves navigation.

Most of the object breakdown translates without residue:

- **diagnosis** is the act "the clinician diagnosed AKI", whose grounds are recorded in Cause;
- **"the patient has AKI"** is derived from the acts "diagnosed" and "withdrew the diagnosis";
- **the nosological class** is a taxonomy separated from activity;
- **the stage** is derived from transition events. The transition as an event with grounds is primary, and the stage is the name of the interval between transitions.

### 3.2. Regime

The translation gets stuck on the disease itself. Changes in the organism are not acts: the event "creatinine rose" has no performer, only a recording actor. Disease fits neither process, nor action, nor activity. It needs another place.

That place is the **regime**, the temporal structure of a system. A regime is the way in which the events of a system condition one another. It does not exist apart from the system, is distinguishable only over an interval, and can change while the system itself persists. A state is a set of values at a moment; a regime is a pattern of conditioning over an interval. So a state can be read off a snapshot, and a regime by definition cannot. In the clinic this is known empirically: a stage defined through dynamics (such as the KDIGO stage of AKI) cannot be computed from a snapshot.

A functional system normally closes through a result event: deviation → correction → normal result. A pathological regime closes by bypassing the result: one deviation causes the next (*circulus vitiosus*). A closed loop can be damping (self-limitation, recovery), stationary (chronic course) or growing (progression). Damping is also a regime, not a state: it is recognized by the ratio of deviations in successive cycles.

### 3.3. Adopted definitions

- **Disease** is a pathological regime of the organism's activity or of the actions and processes within it. It is a deformation of the temporal structure while the integrity of the organism is preserved.
- **Disease course** is a regime on a particular interval: it has time bounds, and an actor distinguishes it.
- **Clinical case** is an action of medical activity. The processes of the staff (observations, interventions) converge in it towards the result "the regime is opened", and the events of the organism relate to the case as evidence. The disease is not a second individual next to the case but the regime that the case recognizes and manages.
- **Transition** is a restructuring of the closure: an event with grounds. **Stage** is the name of the regime on the interval between restructurings.
- **Disease model** is an executable description of which patterns of records are evidence of the closing, restructuring and opening of the loop. In OGMS it corresponds to the disposition, but the model is executable and falsifiable.

### 3.4. An essential caveat

The disease itself is not in the records. The records capture the actions of the staff, observations and interventions, and the course is reconstructed from them. Nobody records the conditioning edges between the organism's events: the model sets them. So in the graph the disease is **constituted by the model**. Consequences:

- two models of one disease give two courses on the same observations. Plurality here is a property, not a defect;
- one observation can be evidence of two regimes. The observation is not moved inside the case; it is linked to it and stays available to the models of concurrent diseases;
- a stage has a **basis**: observed, inferred or taken by default. It belongs to the transition event, not to the stage attribute;
- **the absence of an event** is not an event. The inference "there is no response" is admissible only as an inference of the model with an explicit horizon and grounds;
- the processes of the staff also have a regime (frequency of measurements, rhythm of examinations). In the data it is visible more directly than the regime of the organism and easily substitutes for it. The model must distinguish which regime it is reading.

### 3.5. Pathology and norm

A separate model of the "healthy organism" is not needed: the criterion of pathology is set by the applied disease model with its own medical justification. Norms of individual indicators are local grounds for comparison, not a model of the whole healthy regime. Three results are distinguished:

1. a regime was detected by model M;
2. no regime was detected by the checked models;
3. the check did not take place, or the data for it are insufficient.

The result "not detected" is a full record of a check: it has a subject, a set of models, data and a time horizon. The system does not need the statement "the patient is healthy". The more precise one is enough: "on these data, over this interval, the applied models detected no pathological regimes".

## 4. The proposed solution

The subject of the work is the course of a particular disease in a particular patient, that is, an object distributed in time. To extract it from the stream of records, a **disease model** is built. It specifies four things:

1. which records belong to the case and under what conditions the case is recognized (bounds and composition);
2. which stages are distinguished and what determines the transition between them;
3. which interventions are admissible or recommended at each stage, given the accumulated history;
4. how time is treated: which intervals matter and on what scale to count them.

The model is executed over the stream of records and produces its own inferences: assignment of a record to the case, recording of a stage, a transition, a recommendation, the inference "not assessable". Each inference is a separate event with references to the records that conditioned it and to the rules by which it was made.

### 4.1. Properties of the solution

- **Traceability.** An inference is not accompanied by an explanation; it is itself a grounds chain open to examination. The clinician can check both the model and the particular chain. What matters is not that the chain turns out to be correct but that it exists: there is now something to discuss.
- **Targeted correctability.** If the reasoning is wrong, the model is corrected at the place visible from the chain. The error is localized and expressed in the language of the domain: "on such-and-such case such-and-such condition in such-and-such part of the model was not met". In a neural network the error signal is spread over many coefficients and does not translate into meaningful terms.
- **"Unknown" ≠ "negative".** The absence of a culture result and a negative culture are different states. Being unable to assess a transition is itself an inference and a recommendation: "the transition to stage N cannot be assessed because test X has not been done".
- **Tie to the model version.** The model changes during the check, but each inference stays tied to the revision by which it was made. One can see where and why the model changed and which conclusions it affected.

### 4.2. How the model is built

The model is created and refined by a large language model (LLM) under the control of a domain expert. The LLM relies on published knowledge of the disease and on examples prepared by the expert. Every rule of the model has a source: a guideline item or the expert's justification. Proposed dependencies are checked by execution: the model is run on histories, and discrepancies become grounds for a correction. The cycle converges in a manageable number of iterations, because each discrepancy points to a particular place in the model.

The cycle: **knowledge of the disease → LLM proposal → expert decision → executable model → run on histories → discrepancy → targeted correction.** The origin of the rules and the history of their changes are kept.

### 4.3. Time

Three moments are distinguished: when a change **happened**, when it was **noticed** (observation time) and when the information **became available** (time of entry or of publication of the result). The first moment is not directly observed and is reconstructed by the model. The other two are in the data: current record standards separate clinical observation time and entry time. A fourth time is the moment the event is written to the graph (`$Date`). When histories are replayed, this is the run time, and it is not used in clinical logic.

The gap between the moments has different natures. Observation delay depends on when the patient presents and when a test is ordered; it carries clinical meaning and is not erased. Entry delay is an organizational nuisance. Corrections for them are made separately and are part of the model.

For the check this is essential: histories are fed to the system in order of **availability** time, and intervals inside the model are counted by **observation** time. The onset of a stage is introduced as a separate computed inference, from the last negative and the first positive result. The uncertainty of the onset is visible from the grounds themselves.

### 4.4. The tool: boldsea and BSL

The models are executed by **boldsea**, an environment of executable ontologies on event semantics ([Executable Ontologies, arXiv 2509.09775](https://arxiv.org/abs/2509.09775)). Everything that happens is recorded as an event `Base : Type : Value : Cause : Model : Actor : Date`. A model in BSL is executed over the event stream without intermediate code, and changing it does not require a stop. The requirements of the idea map onto the base primitives of the language:

| Requirement of the idea | BSL primitive |
| --- | --- |
| Inference with grounds | The `Cause` field of every derived event; the DAG of conditioning |
| "Unknown" ≠ "negative" | Kleene three-valued logic (T/F/U), the value `⊥`, non-strict access `$$` |
| The inference belongs to a model and an actor | The `Model` and `Actor` fields; the recording actor differs from the performer of the act |
| Transition as an event, not an overwrite | P4 "the past is not edited": a new value is a new event |
| The model changes on the fly | The model is also events of the graph; a correction does not require a stop |
| Multiple assignment, several actors | `Multiple` relations, one property from different actors |

How exactly this is implemented is described in document [02-implementation-in-bsl.md](02-implementation-in-bsl.md).

## 5. The PoC idea

### 5.1. The disease: acute kidney injury by KDIGO

The AKI stage is temporal by its very definition. It is a rise in creatinine by ≥ 0.3 mg/dL within 48 hours, or a rise to 1.5 times or more of the baseline, known or presumed, within 7 days. There is also a urine output criterion: less than 0.5 mL/kg/h for 6 hours or longer. The stage cannot be computed from a snapshot: one needs the history and the baseline, which is itself the outcome of the previous trajectory. Two patients with the same current creatinine and different histories belong to different stages. The separating criterion is built into the clinical definition; there is no need to invent it. The definition is objective, the correct answer is computable, and the fact that the topic is well studied is an advantage for checking the reproducibility of the representation: there is something to compare against.

### 5.2. Why synthetic data, and what they prove

The first check is done on **synthetic data**, followed by comparison on the **open MIMIC-IV demo** (100 patients, available without credentialing). This way the result does not depend on access to a clinical database, on data use agreements or on restrictions on passing data to an LLM.

Synthetic data check the **mechanism**, not clinical validity:

- can a course model be expressed in BSL so that an expert can read it;
- is it executed over the stream with no look-ahead;
- can inferences be traced to records and rules;
- does the model distinguish "unknown" and "negative";
- are stages and transition moments reproduced relative to an independent reference implementation.

Synthetic data have an advantage that real data lack: the **moment the change happened** is known. The generator sets a hidden trajectory of kidney function, and the onset interval inferred by the model ("last negative to first positive") can be compared with the true moment. This measures how far "noticed" lags behind "happened". On real data this moment is unavailable in principle.

**The danger of a vicious circle.** A model built on the generator's data risks reconstructing the generator rather than the disease. Three measures are taken against this:

1. The generator does not encode KDIGO stages. It models a hidden glomerular filtration rate and creatinine kinetics, and the stages are computed from the resulting series by an independent reference implementation.
2. A knowledge firewall: the side that builds the model (expert + LLM) sees neither the code nor the specification of the generator. The model is built from the KDIGO guideline.
3. Comparison on real trajectories: the MIMIC-IV demo is run by the frozen model without tuning.

### 5.3. Hypotheses to test

| No. | Hypothesis | What should result |
| --- | --- | --- |
| G1 | Assignment | The patient's records are distributed among AKI cases (including a recurrence within the same admission); records outside a case stay outside |
| G2 | Stage and transition | Stages and transition moments are reproduced; a transition is an event with grounds, not an assessment at a point |
| G3 | Dependence on history | Patients with the same current creatinine and different histories get different stages and different recommendations; a change of history at one point changes the inference, and the reason is visible in the grounds |
| G4 | Two time scales | The moment a stage is recognized is measured separately by observation time and by availability time; the difference is the contribution of laboratory delay |
| G5 | "Unknown" ≠ "negative" | Where the baseline or the body weight is unknown, the system outputs "not assessable" naming what is missing, not a default stage |
| G6 | Reproducibility of construction | The model is readable, every rule has a source, the number of tuning iterations is manageable |
| G7 | Onset estimate (synthetic data only) | The onset interval inferred by the model is compared with the true moment of change of the hidden trajectory. The systematic lag of "noticed" behind "happened" is measured (it is set by creatinine kinetics); this is exactly the quantity unavailable on real data |

### 5.4. What counts as success

The main thing is confirmation of the idea: a course model is built reproducibly, executed over a stream the system did not see during construction, and its inferences can be traced. Superiority over existing staging methods is neither tested nor claimed. Before the check run, one quantitative threshold is fixed: agreement of stages with the reference implementation (see the plan). It is needed not as proof of superiority but as protection against self-deception.

### 5.5. Limits

- The work is done on synthetic and open de-identified data. No medical system is changed.
- The inferences are for research, are not a medical device and do not affect decisions about patients.
- Synthetic data confirm executability and traceability, but not clinical validity. Validity is the next stage, on full real data.
- The undisturbed course of the disease is unavailable: the model describes the course under observation and treatment.
- Causality "intervention → response" is not inferred in the PoC. Interventions are taken into account as facts, and recommendations as admissible actions.
- The time at which a clinician documents a diagnosis is not measured on open data: in MIMIC-IV diagnosis codes have no time within the admission.

### 5.6. Wordings we avoid

- Not "the system diagnoses earlier than the clinician", but "the moment the stage criteria are met by the available data".
- Not "formal inference means correct": formality means traceability, and correctness is a property of the model.
- Not "the first system where the case is an object": the case as a record exists (POMR, openEHR, FHIR). What is new is executability and grounds.
- Not "explainable AI": the inference is not explained, it consists of grounds.
- Not "the model is trained on data": the model is built from knowledge of the disease, and the data are used for checking and tuning.

## 6. After confirmation

A positive result will confirm that a course model can be built reproducibly and executed by an external system over a stream of records without changing the medical information system. Then there are three directions, and each needs a partner with data:

1. **Full real data.** Credentialed MIMIC-IV (or eICU-CRD, AmsterdamUMCdb), to check clinical validity on thousands of admissions.
2. **Audit of diagnostic delays.** The first practical application is not diagnostic support but measurement: how much time passes from the appearance of grounds for revision to the revision itself, for each disease and unit. Quality services need this, it works on exported data and does not require medical-device status.
3. **Partner data in openEHR/FHIR.** The record standard becomes an adapter: the model's input does not depend on the format. Here one checks what cannot be checked on open data: completeness of records, quality of the two time scales, the time a diagnosis is documented.

After that, diseases with less formal stages (chronic, with transitions by guidelines and clinical judgement). There traceability and targeted correctability will show more fully, but the model also costs more.

---

### Sources in `info/`

This summary is built on the texts: "The Disease Course as an Object in Its Own Right" («Течение заболевания как самостоятельный объект»; English version: `info/The Disease Course as an Object in Its Own Right.md`), "The Ontological Status of Disease: from Object Ontology to Event Ontology" («Онтологический статус болезни: от объектной онтологии к событийной»), "Event Ontology and Medicine" («Событийная онтология и медицина»), "The Epistemic, Ontological and Semantic Status of Disease" («Эпистемический, онтологический и семантический статус болезни»), "Pathologies and Health" («паталоги и здоровье»), "Modelling Disease as a Temporal System" («Моделирование заболевания как темпоральной системы»), "openehr-bsl-monitoring-revised", "Article/Proposal: Plan and Theses" («Статья/заявка: план и тезисы»).
