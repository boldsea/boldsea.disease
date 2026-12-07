# The AKI course model in BSL: implementation idea
*Translated from the Russian original, which is not published in this repository.*

*PoC architecture, decisions taken, and the model checked at step 0 (BSL Kernel v6.1)*

Revision 2 · 5 November 2026 · to [01-concept.md](01-concept.md); check results — [04-step-0-check.md](04-step-0-check.md)

---

This document describes how the idea from the concept text maps onto boldsea: what is fed into the engine, how the model is built, where inferences and their grounds arise, how time works. The model code in Sec. 5 is **version 2**: the first-revision sketch, corrected after step 0 (document 04: ⚠1–⚠8 and findings D1–D12). It loads and runs in the in-memory `eventflow-core` engine. The working file is `model/aki-course.bsl` (the copy for probes is `probe/app-v2.bsl`), initial values are `model/aki-init.bsl`, probes are `probe/*.cjs`. What was checked and what remains open is summarized in Sec. 9.

Reference documents: `boldsea.loc/docs/specs/BSL-Spec-LLM.md` (language and method), `seq-execution.md`, `bsl-operators-reference-and-gaps.md`, `listener-agent-spec.md`.

## 1. Execution pipeline

```
 Synthetic data generator ─┐                              ┌─ KDIGO reference implementation (Python, independent)
 MIMIC-IV demo ────────────┤→ adapter → canonical stream ─┤
                           │           (JSONL, two times) └─ scenario labels / hidden trajectory
                           │                    │
                           │                    ▼
                           │   replayer (Node, in-memory engine): writes by availableAt + ticks
                           │                    │
                           │                    ▼
                           │   boldsea: application "AKI Course" (AKI model, parameters, rule sources)
                           │                    │
                           │                    ▼
                           │   graph export (JSON) → evaluation loop: metrics G1–G7, analysis of discrepancies
                           │                    │
                           │                    ▼
                           └────────────────→ boldsea UI: grounds chains for the demonstration
```

The generator, adapter, reference implementation and metrics are written in Python. The replayer is a Node script that starts the same in-memory `eventflow-core` engine as the step 0 probes. On the stand, MCP cannot write as `feed` and `clock` and cannot reset the graph (D1). The stand is needed to show the chains in the UI: the export of the finished graph is loaded there. Inside the engine there is only the BSL application. The reference implementation and labels are **not fed** into the graph during a checking run. For comparison in the UI they can be loaded after the run as `Conclusion` from separate actors.

## 2. Decisions on semantic questions (Ss1–Ss9)

The debt document left these questions open. For the PoC the following answers are fixed:

| No. | Question | Decision for the PoC |
| --- | --- | --- |
| Ss1 | What a case is | `Observation` is an individual (a staff act with its own time and actor); it is born on the patient and does not belong to the case (matches D-181). `AKICase` is an action concept with computed evidence relations (`creatinineEvidence`, `uoEvidence`, `rrtEvidence`) and computed stages. All inferences about the case are written by the engine (`Actor` = engine, `Model` = the AKI model). **Clarification after step 0:** the case header is created by a BSL package on behalf of the initiating session (D-159), so its actor is `feed`, which wrote the decisive observation. For the PoC this is accepted; the header actor is not used in the analysis. Full "actor = model" comes with the listener agent `akimodel`, after the PoC |
| Ss2 | Basis of a stage | Nested property `basis` on the stage event: `observed` (renal replacement therapy), `inferred` (from a known baseline), `default` (from an estimated baseline). Grounds are in `Cause` and in explicit relations (`priorMinObservation`, `baselineObservation`). "Not assessable" is a separate inference `assessment`, not stage 0. The unknown is not written (D-182) |
| Ss3 | Who assigns a record to a case | A model rule: a computed `Multiple` relation on the case. Expert annotation and the reference implementation are separate actors, compared outside the engine (or by a query after loading `Conclusion`) |
| Ss4 | Absence as grounds | Only through the clock with an explicit horizon: the inference "no repeat creatinine within 48 h" is a derived fact that reads `@("Sim Clock").now` and the horizon parameter. The closed world (`$$$`) is acceptable in clinical logic only for boolean facts that the model itself infers. Checked: clock ticks produce `resolvedAt` by the hold horizon |
| Ss5 | Times | Every record must have `observedAt` and `availableAt`; writing a value without them is forbidden by a gate. "Happened" is only a model inference (`onsetNotBefore`…`onsetAt`). `$.now` and `.$Date` are forbidden in clinical logic; "now" is `@("Sim Clock").now` |
| Ss6 | Baseline | Three methods coexist: `min7d` (minimum over the 7 days before the observation), `preAdmission` (mean of outpatient values 7–365 days before admission), `imputed` (back-calculation by MDRD at GFR 75; computed by the adapter). The method vocabulary is shared (D12). The choice is set by the parameter `baselinePolicy`; the method is written as a nested property. The threshold uses `min7d`, as the reference implementation does. Step 0 showed a consequence: a patient with CKD and an outpatient value older than 7 days gets "not assessable" under `min7d`, and "no AKI" under `preAdmissionFirst` |
| Ss7 | Case boundaries | Onset is the interval from the last negative creatinine to the first positive observation from any source: creatinine, urine output or RRT start (D8). The last negative result is the grounds for the boundary (`onsetBoundObservation`), but not evidence of the case. The end is `resolvedAt`: the first value of a series in which the stage 1 criterion against the case baseline is not met (less than `ratio1` × baseline and less than baseline + `absRise`), held for `resolutionHold` without RRT; creatinine on RRT is not counted, the hold starts no earlier than the end of RRT (expert decision Ss7.2, document 07; model v2.8). Before v2.8, `resolutionFactor` = 1.25 stood in place of the stage 1 criterion. For a purely oliguric case, the first hour with normal urine output takes the place of creatinine. The end is not `Immutable` (v2.9, document 16, M9): a late result that deviates within the hold window revokes a confirmed end. Therefore all queries from which the end is inferred are bounded by the end itself on the right, including the grounds for the case baseline (`caseBaselineObservation` is taken from `creatinineEvidence`). A new case is born only by a positive observation made after the end of the previous ones and their hold window (D5) |
| Ss8 | Intervention and response | Deferred. Interventions are facts, recommendations are derived facts about permissible actions, causality is not inferred |
| Ss9 | Model version | Binding to the version is held by the run: the graph is built anew for each model version, the version is written in the export metadata and in `RuleSource.ruleVersion`. There are no model events in `Cause` (D7). What goes there are the values read, including the `AKI Settings` parameters, so a threshold change is visible in the chain directly. `RuleSource` is linked to the inference by the string `ruleRef` (model / property), not by a causal link |

## 3. Canonical stream

Every source is brought to one stream. The model is written against it and does not depend on the source.

| Model (concept) | Meaning | Properties from the source |
| --- | --- | --- |
| `Model Patient` (`Patient`) | A patient within one admission with the preceding outpatient history | `admittedAt`, `dischargedAt`, `baselineImputed` (+ `method`) |
| `Model Creatinine` (`Observation`) | Serum creatinine, mg/dL (the adapter converts from µmol/L) | `patient`, `value`, `observedAt`, `availableAt`, `setting`, `sourceRef` |
| `Model UrineOutput` (`Observation`) | Urine output for the hour ending at `observedAt`, mL | the same |
| `Model Weight` (`Observation`) | Body weight, kg | the same |
| `Model RRT` (`Intervention`) | Renal replacement therapy | `patient`, `availableAt`, `startedAt`, `endedAt`, `sourceRef` |
| `Model Nephrotoxic` (`Intervention`) | Nephrotoxic drug | the same + `drug` |
| `Model Clock` (`Clock`) | Model clock, singleton `Sim Clock` | `now` (written only by the actor `clock`) |

Stream rules:

- The kind of observation is set by the model, not by a `kind` attribute: one concept `Observation`, several models. Queries `$Model == "Model Creatinine"` are indexed.
- If the source has no availability time, `availableAt := observedAt`, and this is reflected in `sourceRef` (for example, for urine output in MIMIC).
- The stream has no assignment to a case and no stages: these are model inferences.
- **The order of package lines is part of the contract** (D3): `patient`, `observedAt`, `availableAt`, `setting`, `sourceRef`, and `value` last. For interventions, `availableAt` comes before `startedAt`. Gates are checked line by line: `value` before `observedAt` is rejected.
- **Time format** is strictly `YYYY-MM-DDTHH:MM:SS.sssZ`, because `DateTime` is compared as text (⚠4).
- Patients on chronic dialysis are excluded by the adapter, as by the reference implementation (D10).
- The unit of a run is one admission (T9: isolation by patient). The graph for each patient is fresh: load the application → replay → export.

JSONL line format (one record; the replayer writes the fields in contract order):

```json
{"patient":"P0042","model":"Model Creatinine","id":"scr-P0042-0007","value":1.9,
 "observedAt":"2150-03-02T08:15:00.000Z","availableAt":"2150-03-02T10:40:00.000Z",
 "setting":"inpatient","sourceRef":"gen:P0042:7"}
```

## 4. Structure of the model by layers

The model follows the BSL method (Sec. 8–10 of the specification): a process is a stream of events, each node answers only the question of *when* its event can arise, and derived facts are inferred by `SetValue` and nested into what they are about.

**Layer 0 — parameters and clock.** All KDIGO thresholds are in the singleton `AKI Settings` (rule R8: a number in a condition is a parameter). The clock `Sim Clock` is moved only by the replayer, and only forward.

**Layer 1 — observations: a criterion at a point, computed from history.** Each creatinine measurement itself carries derived facts: the number of candidates in the 48 h and 7-day windows, the observation with the 48 h minimum and its value, the rise, the baseline observation and its value with the method, the ratio to it, assessment completeness (`complete` / `partial` / `notAssessable` and what exactly is missing), the creatinine stage. The minimum and the baseline are taken from an explicitly selected observation (`priorMinObservation`, `baselineObservation`): `Cause` collects everything read, not the decisive one (⚠1), and only the explicit relation says which observation gave the number. Completeness and stage are computed when all inferred inputs have already been inferred, so there are no intermediate values inside a package (D3). For urine output: the weight at the time of observation (D9), the rate over 6/12/24 h, and the urine output stage, including 12 h anuria. Urine output derivatives are recomputed only within `recalcHorizon` from availability, then frozen by the one-time fact `uoFrozen`. Without freezing, each new hourly value recomputes the windows of all previous ones (⚠7). And if a clock condition is put directly on the inferences, each tick rechecks all previous urine output hours — this surfaced on MIMIC demo (Sec. 9). In this way each inference is bound to the event it is about (P3) and gets its own `Cause`. If a result arrives late, the derived facts of later observations are recomputed. A new value is a new event, and the revision stays in the history (P4).

**Layer 2 — case birth.** A positive observation (creatinine or urine output with stage ≥ 1) or an RRT start generates a BSL package that creates an `AKICase` (attribute `DataType: BSL`) under three conditions: the observation was made after admission (pre-admission history is baseline only; found on MIMIC demo), the patient has no open case, and has no case that ended later than this observation (D5). The case label is deterministic (patient + episode number) and is computed only on such observations. After the birth the condition is false and the label is frozen. A repeated package with the same label produces no duplicates (⚠3).

**Layer 3 — the case.** Assignment is computed evidence relations from the start to the end of the case: all creatinine and the deviating urine output hours. Onset: the first positive observation from any source and the last negative creatinine before it. The stage is the maximum of the evidence stages. It is written only when there is evidence; otherwise a false transition "to 0" arose at birth (D4). Each new stage value is a **transition**: an event with `Cause` and nested `basis` (revised, for example at RRT start), `stageObservedAt` (observation timeline; revised by a late result, D6), `recognizedAt` (availability timeline, by the clock; immutable), `recognitionDelay`. The end is `resolvedAt`, whose condition relies on the clock and the hold horizon. Recommendations are derived boolean facts.

**Layer 4 — rule sources (T5).** A `RuleSource` individual for each derived property: reference to the rule, guideline and item, rationale, version number, act of acceptance by the expert. It does not change the model semantics; showing it next to the rule is a task for the UI.

**Layer 5 — reference implementation and annotation (only after the run).** `Conclusion` from the actors `kdigoref` and `expert`. The model does not read them.

On rule R1 ("a condition reads facts, not a status"): `stageScr` and `stage` are not process statuses but derived facts (R14) from which other inferences are built. The "open / resolved" projection for lists (`episodeStatus`) is read by no one.

## 5. Model (version 2.10)

```bsl
# =====================================================================
# AKI Course PoC — model v2.10 (BSL Kernel v6.1, eventflow-core with D-183/D-184, D-185): v2.1 (docs/08)
# + MinBy/MaxBy, Union(a, b, c), Median, path through an empty link in onsetAt (docs/10, v2.3); no freezing of creatinine windows (v2.4);
# case onset — minimum over each series separately (v2.5); stage check at case birth — in SetValue, not in Condition:
# grounds of the birth in Cause (v2.6, document 16, M6; values the same as in v2.5); case grounds and baseline
# are revised by a late result, equal values in MinBy — by earlier observedAt (v2.7, document 16, M1, M3);
# episode end per expert decision Ss7.2: stage 1 criteria against the case baseline, without creatinine on RRT (v2.8, M5);
# a confirmed end is revoked by a late result from the hold window, the baseline grounds are bounded by the end (v2.9, M9);
# no freezing of urine output derivatives: a late weight revises urine output hours retroactively (v2.10, M7, M2).
# Checked on the stand (docs/08) and in the in-memory engine: probe/v21-checks.cjs, bench/ (comparison with v2 — docs/02, Sec. 9).
# Node table (BSL method, Sec. 11): node — actor — what it is fixed on — condition facts
#   Observation (birth)             feed     —              —
#   value                           feed     observation    observedAt and availableAt set
#   priorMinObservation … stageScr  engine   observation    value set
#   weightObservation … stageUo     engine   observation    value set
#   openCase (BSL package)          initiator observation   point stage ≥ 1, no open case,
#                                                           observation later than the end of previous cases
#   AKICase.evidence, stage …       engine   case           onsetAt set
#   resolvedAt                      engine   case           series of normal values + horizon by the clock
#   Sim Clock.now                   clock    clock          monotonicity
#   RuleSource.acceptedBy           expert   source         —
# =====================================================================

# ---------- Concepts ----------
Concept: Individual: Patient
Concept: Individual: Observation
Concept: Individual: Intervention
Concept: Individual: AKICase
Concept: Individual: Clock
Concept: Individual: Settings
Concept: Individual: RuleSource
Concept: Individual: Conclusion

# ---------- Actors and roles ----------
Actor: Individual: feed
Actor: Individual: clock
Actor: Individual: expert
Actor: Individual: kdigoref

Role: Individual: dataFeed
Role: Individual: timekeeper
Role: Individual: clinicalExpert
Role: Individual: reference

Organization: Model: OrganizationModel
: Role: dataFeed
:: Multiple: 1
:: Permission: supervisor
: Role: timekeeper
:: Permission: supervisor
: Role: clinicalExpert
:: Multiple: 1
:: Permission: supervisor
: Role: reference
:: Multiple: 1
:: Permission: supervisor

Organization: Individual: ThisOrganization
: Model: OrganizationModel
: dataFeed: feed
: timekeeper: clock
: clinicalExpert: expert
: reference: kdigoref

# ---------- Properties (global) ----------
Relation: Individual: patient
: Range: Patient

Attribute: Individual: value
: DataType: Numeric

Attribute: Individual: observedAt
: DataType: DateTime

Attribute: Individual: availableAt
: DataType: DateTime

Attribute: Individual: startedAt
: DataType: DateTime

Attribute: Individual: endedAt
: DataType: DateTime

Attribute: Individual: admittedAt
: DataType: DateTime

Attribute: Individual: dischargedAt
: DataType: DateTime

Attribute: Individual: now
: DataType: DateTime

Attribute: Individual: sourceRef
: DataType: String

Attribute: Individual: drug
: DataType: String

Attribute: Individual: setting
: DataType: EnumType
: AttributeValue: outpatient
: AttributeValue: inpatient

# parameters
Attribute: Individual: absRise
: DataType: Numeric
Attribute: Individual: ratio1
: DataType: Numeric
Attribute: Individual: ratio2
: DataType: Numeric
Attribute: Individual: ratio3
: DataType: Numeric
Attribute: Individual: scrAbs3
: DataType: Numeric
Attribute: Individual: window48h
: DataType: Duration
Attribute: Individual: window7d
: DataType: Duration
Attribute: Individual: lookbackBaseline
: DataType: Duration
Attribute: Individual: uoWindow1
: DataType: Duration
Attribute: Individual: uoWindow2
: DataType: Duration
Attribute: Individual: uoWindow3
: DataType: Duration
Attribute: Individual: uoThreshold1
: DataType: Numeric
Attribute: Individual: uoThreshold3
: DataType: Numeric
Attribute: Individual: resolutionHold
: DataType: Duration
Attribute: Individual: baselinePolicy
: DataType: EnumType
: AttributeValue: min7d
: AttributeValue: preAdmissionFirst
: AttributeValue: withImputed

# derived facts of observations
Attribute: Individual: priorMin48h
: DataType: Numeric
Attribute: Individual: rise48h
: DataType: Numeric
Attribute: Individual: absRiseMet
: DataType: Boolean
Attribute: Individual: baselineMin7d
: DataType: Numeric
Attribute: Individual: baselinePreAdmission
: DataType: Numeric
Attribute: Individual: baselineImputed
: DataType: Numeric
Attribute: Individual: baseline
: DataType: Numeric
Attribute: Individual: method
: DataType: EnumType
: AttributeValue: min7d
: AttributeValue: preAdmission
: AttributeValue: imputed
Attribute: Individual: ratio
: DataType: Numeric
Attribute: Individual: assessment
: DataType: EnumType
: AttributeValue: complete
: AttributeValue: partial
: AttributeValue: notAssessable
Attribute: Individual: missing
: DataType: EnumType
: AttributeValue: baseline
: AttributeValue: prior48h
: AttributeValue: weight
: AttributeValue: uoWindow
: Multiple: 1
Attribute: Individual: stageScr
: DataType: Integer
Attribute: Individual: onRrt
: DataType: Boolean
Attribute: Individual: weightKg
: DataType: Numeric
Attribute: Individual: uo6h
: DataType: Numeric
Attribute: Individual: uo12h
: DataType: Numeric
Attribute: Individual: uo24h
: DataType: Numeric
Attribute: Individual: stageUo
: DataType: Integer
Attribute: Individual: caseLabel
: DataType: String
Attribute: Individual: openCase
: DataType: BSL
Attribute: Individual: error
: DataType: String

# case
Relation: Individual: onsetObservation
: Range: Observation
Relation: Individual: onsetScrObservation
: Range: Observation
Relation: Individual: onsetUoObservation
: Range: Observation
Relation: Individual: creatinineEvidence
: Range: Observation
: Multiple: 1
Relation: Individual: uoEvidence
: Range: Observation
: Multiple: 1
Relation: Individual: rrtEvidence
: Range: Intervention
: Multiple: 1
Relation: Individual: nephrotoxicActive
: Range: Intervention
: Multiple: 1
Attribute: Individual: lowerLimit
: DataType: DateTime
Attribute: Individual: onsetAt
: DataType: DateTime
Attribute: Individual: onsetNotBefore
: DataType: DateTime
Attribute: Individual: caseBaseline
: DataType: Numeric
Attribute: Individual: stage
: DataType: Integer
Attribute: Individual: basis
: DataType: EnumType
: AttributeValue: observed
: AttributeValue: inferred
: AttributeValue: default
Attribute: Individual: stageObservedAt
: DataType: DateTime
Attribute: Individual: recognizedAt
: DataType: DateTime
Attribute: Individual: recognitionDelay
: DataType: Duration
Attribute: Individual: lastAbnormalAt
: DataType: DateTime
Attribute: Individual: recoveryFrom
: DataType: DateTime
Attribute: Individual: resolvedAt
: DataType: DateTime
Attribute: Individual: lastScrAt
: DataType: DateTime
Attribute: Individual: recRepeatScr
: DataType: Boolean
Attribute: Individual: recReviewNephrotoxics
: DataType: Boolean
Attribute: Individual: recRRTEvaluation
: DataType: Boolean
Attribute: Individual: recMeasureWeight
: DataType: Boolean
Attribute: Individual: episodeStatus
: DataType: EnumType
: AttributeValue: open
: AttributeValue: resolved

# v2: explicit grounds for numbers (⚠1), weight at the time of observation (D9), onset from any source (D8)
Attribute: Individual: n48h
: DataType: Integer
Attribute: Individual: n7d
: DataType: Integer
Relation: Individual: priorMinObservation
: Range: Observation
Relation: Individual: baselineObservation
: Range: Observation
Relation: Individual: weightObservation
: Range: Observation
Relation: Individual: onsetBoundObservation
: Range: Observation
Relation: Individual: onsetIntervention
: Range: Intervention
Attribute: Individual: recalcHorizon
: DataType: Duration
Attribute: Individual: tolerance
: DataType: Numeric
# v2.1
Relation: Individual: caseBaselineObservation
: Range: Observation
Relation: Individual: akiCase
: Range: AKICase
Attribute: Individual: eventAt
: DataType: DateTime

# rule sources and conclusions
Attribute: Individual: ruleRef
: DataType: String
Attribute: Individual: guideline
: DataType: String
Attribute: Individual: section
: DataType: String
Attribute: Individual: rationale
: DataType: Text
Attribute: Individual: ruleVersion
: DataType: Integer
Act: Individual: acceptedBy
: Range: Actor
Attribute: Individual: conclusionKind
: DataType: EnumType
: AttributeValue: akiStage
: AttributeValue: caseStart
: AttributeValue: caseEnd
Attribute: Individual: documentedAt
: DataType: DateTime


# ---------- Layer 0: parameters and clock ----------
Settings: Model: Model AKI Settings
: Permission: clinicalExpert
: Condition: Count($($Model == "Model AKI Settings")) == 0
: Attribute: absRise
:: Permission: clinicalExpert
: Attribute: ratio1
:: Permission: clinicalExpert
: Attribute: ratio2
:: Permission: clinicalExpert
: Attribute: ratio3
:: Permission: clinicalExpert
: Attribute: scrAbs3
:: Permission: clinicalExpert
: Attribute: window48h
:: Permission: clinicalExpert
: Attribute: window7d
:: Permission: clinicalExpert
: Attribute: lookbackBaseline
:: Permission: clinicalExpert
: Attribute: uoWindow1
:: Permission: clinicalExpert
: Attribute: uoWindow2
:: Permission: clinicalExpert
: Attribute: uoWindow3
:: Permission: clinicalExpert
: Attribute: uoThreshold1
:: Permission: clinicalExpert
: Attribute: uoThreshold3
:: Permission: clinicalExpert
: Attribute: resolutionHold
:: Permission: clinicalExpert
: Attribute: baselinePolicy
:: Permission: clinicalExpert
: Attribute: recalcHorizon
:: Permission: clinicalExpert
: Attribute: tolerance
:: Permission: clinicalExpert

Clock: Model: Model Clock
: Permission: timekeeper
: Condition: Count($($Model == "Model Clock")) == 0
: Attribute: now
:: Permission: timekeeper
:: ValueCondition: IsUndefined($$.now) || $Input > $$.now

# ---------- Patient ----------
Patient: Model: Model Patient
: Permission: dataFeed
: Attribute: admittedAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: dischargedAt
:: Permission: dataFeed
: Attribute: baselineImputed
:: Permission: dataFeed
:: Attribute: method
::: Permission: dataFeed
: Attribute: baselinePreAdmission
:: SetValue: Median($($Model == "Model Creatinine", patient == $CurrentIndividual, setting == "outpatient", observedAt < $.admittedAt, DateDiff($.admittedAt, $It.observedAt) <= @("AKI Settings").lookbackBaseline, DateDiff($.admittedAt, $It.observedAt) >= @("AKI Settings").window7d).value)

# ---------- Layer 1: creatinine ----------
# The order of package lines is the adapter contract (D3): patient, observedAt, availableAt, setting, sourceRef, value.
# Derivatives are computed only after value; window candidates are only observations with value.
Observation: Model: Model Creatinine
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: observedAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
:: ValueCondition: $Input >= $$.observedAt
: Attribute: setting
:: Permission: dataFeed
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)
# KDIGO: rise ≥ 0.3 mg/dL within 48 h; the grounds are a specific observation (⚠1)
: Attribute: n48h
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h))
: Attribute: n7d
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window7d))
# minimum over 48 h; on equal values — the earlier observation, on equal time — by label (M3, v2.7)
: Relation: priorMinObservation
:: Condition: IsDefined($$.value)
:: SetValue: MinBy(OrderBy(OrderBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h), $It.$Value), $It.observedAt), $It.value)
: Attribute: priorMin48h
:: SetValue: @.priorMinObservation.value
: Attribute: rise48h
:: SetValue: $$.value - $$.priorMin48h
: Attribute: absRiseMet
:: SetValue: $$.rise48h >= @("AKI Settings").absRise - @("AKI Settings").tolerance   # [F11] tolerance for binary arithmetic
# KDIGO: rise ≥ 1.5 times the baseline within 7 days; Ss6 — several methods; on equal values — the earlier observation, on equal time — by label (M3, v2.7)
: Relation: baselineObservation
:: Condition: IsDefined($$.value)
:: SetValue: MinBy(OrderBy(OrderBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window7d), $It.$Value), $It.observedAt), $It.value)
: Attribute: baselineMin7d
:: SetValue: @.baselineObservation.value
: Attribute: baseline
:: SetValue: @("AKI Settings").baselinePolicy == "min7d" ? $$.baselineMin7d : @("AKI Settings").baselinePolicy == "preAdmissionFirst" ? Coalesce(@@.patient.baselinePreAdmission, $$.baselineMin7d) : Coalesce(@@.patient.baselinePreAdmission, $$.baselineMin7d, @@.patient.baselineImputed)
:: Attribute: method
::: SetValue: (@("AKI Settings").baselinePolicy != "min7d" && IsDefined(@@.patient.baselinePreAdmission)) ? "preAdmission" : IsDefined($$.baselineMin7d) ? "min7d" : IsDefined($$.baseline) ? "imputed" : undefined
: Attribute: ratio
:: SetValue: $$.value / $$.baseline
# G5: "unknown" ≠ "negative". D3: computed when all inferred inputs have already been inferred
: Attribute: assessment
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)   # [ready] readiness guard: the window is empty or the inference is computed
:: SetValue: (IsDefined($$.ratio) && IsDefined($$.absRiseMet)) ? "complete" : (IsDefined($$.ratio) || IsDefined($$.absRiseMet)) ? "partial" : "notAssessable"
: Attribute: missing
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)   # [ready] readiness guard: the window is empty or the inference is computed
:: SetValue: Map(["baseline", "prior48h"], (($It == "baseline" && IsUndefined($$.baseline)) || ($It == "prior48h" && IsUndefined($$.priorMin48h))) ? $It : undefined)
: Attribute: stageScr
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)   # [ready] readiness guard: the window is empty or the inference is computed
:: SetValue: (IsUndefined($$.ratio) && IsUndefined($$.absRiseMet)) ? undefined : (Coalesce($$.ratio, 0) >= @("AKI Settings").ratio3 - @("AKI Settings").tolerance || ($$.value >= @("AKI Settings").scrAbs3 && ($$$.absRiseMet == true || Coalesce($$.ratio, 0) >= @("AKI Settings").ratio1 - @("AKI Settings").tolerance))) ? 3 : Coalesce($$.ratio, 0) >= @("AKI Settings").ratio2 - @("AKI Settings").tolerance ? 2 : (Coalesce($$.ratio, 0) >= @("AKI Settings").ratio1 - @("AKI Settings").tolerance || $$$.absRiseMet == true) ? 1 : 0
# Ss7.2 (M5): creatinine drawn during RRT is not counted for the episode end
: Attribute: onRrt
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model RRT", patient == $.patient, startedAt <= $.observedAt, IsUndefined($$It.endedAt) == true || endedAt >= $.observedAt)) > 0
# ---------- Layer 2: case birth (D5): positive, after admission, no open case, later than the end of previous ones ----------
# pre-admission history (up to 365 days) is baseline only, it does not give birth to cases
: Attribute: caseLabel
# M6: the stage is the grounds of the birth, so it is in SetValue (in Cause); Condition has only "no case yet"
:: Condition: Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= DateAdd($.observedAt, -@("AKI Settings").resolutionHold))) == 0
:: SetValue: $$.stageScr >= 1 && $$.observedAt > @@.patient.admittedAt ? Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1)) : undefined
# [O4] the package template uses the path @.patient.$Value (doc. 06, Pp5.2): patientLabel is not needed
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel
    : Model: Model AKICase
    : patient: @.patient.$Value

# ---------- Layer 1: urine output and body weight ----------
Observation: Model: Model Weight
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: observedAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
:: ValueCondition: $Input >= $$.observedAt   # [F6]
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# M7, M2 (v2.10): urine output derivatives are not frozen (like creatinine windows since v2.4): a weight entered later than a urine output hour
# revises it retroactively — D9 "weight at the time of observation" does not depend on availability. Before v2.10 the hours
# were frozen via recalcHorizon from availability (⚠7, uoFrozen); after T-435 freezing is not needed for speed
Observation: Model: Model UrineOutput
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: observedAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
:: ValueCondition: $Input >= $$.observedAt   # [F6]
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)
# D9: weight at the time of observation; if there are no earlier weighings — the first known one
: Relation: weightObservation
:: Condition: IsDefined($$.value)
:: SetValue: Coalesce(MaxBy($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt), $It.observedAt), MinBy($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true), $It.observedAt))
: Attribute: weightKg
:: SetValue: @.weightObservation.value
# KDIGO: < 0.5 mL/kg/h over 6 / 12 h, < 0.3 mL/kg/h over 24 h or anuria for 12 h; mean over the window; only a filled window
: Attribute: uo6h
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow1)) >= @("AKI Settings").uoWindow1 / 3600 ? Sum($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow1).value) / ($$.weightKg * @("AKI Settings").uoWindow1 / 3600) : undefined
: Attribute: uo12h
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow2)) >= @("AKI Settings").uoWindow2 / 3600 ? Sum($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow2).value) / ($$.weightKg * @("AKI Settings").uoWindow2 / 3600) : undefined
: Attribute: uo24h
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow3)) >= @("AKI Settings").uoWindow3 / 3600 ? Sum($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow3).value) / ($$.weightKg * @("AKI Settings").uoWindow3 / 3600) : undefined
: Attribute: missing
:: Condition: IsDefined($$.value)
:: SetValue: Map(["weight", "uoWindow"], (($It == "weight" && IsUndefined($$.weightKg)) || ($It == "uoWindow" && IsDefined($$.weightKg) && IsUndefined($$.uo6h))) ? $It : undefined)
: Attribute: stageUo
:: SetValue: IsUndefined($$.uo6h) ? undefined : (Coalesce($$.uo24h, 1) < @("AKI Settings").uoThreshold3 || Coalesce($$.uo12h, 1) == 0) ? 3 : Coalesce($$.uo12h, 1) < @("AKI Settings").uoThreshold1 ? 2 : $$.uo6h < @("AKI Settings").uoThreshold1 ? 1 : 0
# D8: oliguria also gives birth to a case
: Attribute: caseLabel
# M6: the stage is the grounds of the birth, so it is in SetValue (in Cause); Condition has only "no case yet"
:: Condition: Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= DateAdd($.observedAt, -@("AKI Settings").resolutionHold))) == 0
:: SetValue: $$.stageUo >= 1 && $$.observedAt > @@.patient.admittedAt ? Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1)) : undefined
# [O4] the package template uses the path @.patient.$Value (doc. 06, Pp5.2): patientLabel is not needed
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel
    : Model: Model AKICase
    : patient: @.patient.$Value

# ---------- Interventions (D12: gate on availableAt) ----------
Intervention: Model: Model RRT
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: startedAt
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.availableAt)
: Attribute: endedAt
:: Permission: dataFeed
:: Condition: IsDefined($$.startedAt)
# D8: RRT start also gives birth to a case
: Attribute: caseLabel
:: Condition: IsDefined($$.startedAt) && $$.startedAt > @@.patient.admittedAt && Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= DateAdd($.startedAt, -@("AKI Settings").resolutionHold))) == 0
:: SetValue: Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1))
# [O4] the package template uses the path @.patient.$Value (doc. 06, Pp5.2): patientLabel is not needed
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel
    : Model: Model AKICase
    : patient: @.patient.$Value

Intervention: Model: Model Nephrotoxic
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: drug
:: Permission: dataFeed
: Attribute: startedAt
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.availableAt)
: Attribute: endedAt
:: Permission: dataFeed
:: Condition: IsDefined($$.startedAt)

# ---------- Layer 3: case ----------
AKICase: Model: Model AKICase
: Permission: dataFeed   # [F8] birth — only by a package from the initiator feed
: Relation: patient
:: Immutable: 1
# left boundary: end of the previous episode or admission; computed once. Immutable stays (M1): without it the query
# would pick up resolvedAt of this and the following episodes. A new case is born only after the hold window of the previous one (M9), so
# revocation of the previous episode's end by a late result from its hold window does not affect the boundary of the new one
: Attribute: lowerLimit
:: SetValue: Coalesce(Last(OrderBy($($Base == "AKICase", patient == $.patient, IsDefined($$It.resolvedAt) == true).resolvedAt, $It)), @.patient.admittedAt)
:: Immutable: 1
# D8: onset is the first positive observation (creatinine or urine output) or RRT start after the boundary
# minimum over each series separately (v2.5): a urine output record does not recompute the creatinine series and vice versa; on equal time — creatinine
: Relation: onsetScrObservation
:: SetValue: MinBy($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, stageScr >= 1), $It.observedAt)
: Relation: onsetUoObservation
:: SetValue: MinBy($($Model == "Model UrineOutput", patient == $.patient, observedAt > $.lowerLimit, stageUo >= 1), $It.observedAt)
: Relation: onsetObservation
:: SetValue: (IsUndefined(@.onsetUoObservation.observedAt) || (IsDefined($$.onsetScrObservation) && @.onsetScrObservation.observedAt <= @.onsetUoObservation.observedAt)) ? $$.onsetScrObservation : $$.onsetUoObservation
: Relation: onsetIntervention
:: SetValue: MinBy($($Model == "Model RRT", patient == $.patient, startedAt > $.lowerLimit), $It.startedAt)
: Attribute: onsetAt
:: SetValue: (IsUndefined(@.onsetIntervention.startedAt) || (IsDefined($$.onsetObservation) && @.onsetObservation.observedAt <= @.onsetIntervention.startedAt)) ? @.onsetObservation.observedAt : @.onsetIntervention.startedAt
# onset bound: the last negative creatinine before onset is the grounds of the interval, but not evidence of the case (D10)
: Relation: onsetBoundObservation
:: SetValue: MaxBy($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, observedAt < $.onsetAt, stageScr == 0), $It.observedAt)
: Attribute: onsetNotBefore
:: SetValue: @.onsetBoundObservation.observedAt
# the case baseline is that of the first positive creatinine; a purely oliguric case has none.
# M1 (v2.7): without Immutable — a late result that became the first positive one revises the grounds and the baseline.
# M9 (v2.9): the grounds are taken from creatinineEvidence, i.e. bounded on the right by the episode end, like all queries
# from which the end itself is inferred: otherwise a positive creatinine of the next period becomes the grounds of this episode
: Relation: caseBaselineObservation
:: SetValue: MinBy(Filter(@.creatinineEvidence, $$It.stageScr >= 1), $It.observedAt)
: Attribute: caseBaseline
:: SetValue: @.caseBaselineObservation.baseline   # [F9] the grounds are an explicit relation
# G1: assignment — from onset to end; urine output — only deviating hours
: Relation: creatinineEvidence
:: SetValue: $($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.onsetAt, IsUndefined($$.resolvedAt) == true || observedAt <= $$.resolvedAt)
: Relation: uoEvidence
:: SetValue: $($Model == "Model UrineOutput", patient == $.patient, stageUo >= 1, observedAt >= $.onsetAt, IsUndefined($$.resolvedAt) == true || observedAt <= $$.resolvedAt)
: Relation: rrtEvidence
:: SetValue: $($Model == "Model RRT", patient == $.patient, startedAt > $.lowerLimit, IsUndefined($$.resolvedAt) == true || startedAt <= $$.resolvedAt)   # [F1]
# G2: stage; each new value is a transition with grounds. D4: only when there is evidence
: Attribute: stage
:: Condition: Count($.creatinineEvidence) + Count($.uoEvidence) + Count($.rrtEvidence) > 0
:: SetValue: Max(Max(Coalesce(MaxOf(Map(@.creatinineEvidence, $$It.stageScr)), 0), Coalesce(MaxOf(Map(@.uoEvidence, $$It.stageUo)), 0)), Count($.rrtEvidence) > 0 ? 3 : 0)
# basis is revised: an RRT that has started makes an already established stage 3 observed; the previous basis stays in the history
:: Attribute: basis
::: SetValue: Count($.rrtEvidence) > 0 ? "observed" : Contains(Map(@.creatinineEvidence, $$It.baseline.method), "imputed") ? "default" : "inferred"
# D6: the moment on the observation timeline is revised by a late result; the recognition moment is not
:: Attribute: stageObservedAt
::: SetValue: First(OrderBy(Union(Map(Filter(@.creatinineEvidence, $$It.stageScr >= $.stage), $It.observedAt), Map(Filter(@.uoEvidence, $$It.stageUo >= $.stage), $It.observedAt), $.stage == 3 ? Map(@.rrtEvidence, $It.startedAt) : []), $It))   # [F4]
:: Attribute: recognizedAt
::: SetValue: @("Sim Clock").now
::: Immutable: 1
:: Attribute: recognitionDelay
::: SetValue: DateDiff($.stage.recognizedAt, $.stage.stageObservedAt)
# Ss7: case end — a series of normal values held for the horizon by the clock, without RRT.
# Ss7.2 (expert, document 07; v2.8, M5): creatinine is a deviation while the stage 1 criterion against the case baseline is met
# (not less than ratio1 × caseBaseline or caseBaseline + absRise) or it is positive itself [F10]; creatinine on RRT is not counted;
# the end of RRT is also a deviation, so the hold is counted no earlier than the end of RRT
: Attribute: lastAbnormalAt
:: SetValue: Last(OrderBy(Union(Map(Filter(@.creatinineEvidence, Coalesce($$It.onRrt, false) == false && (Coalesce($$It.stageScr, 0) >= 1 || (IsDefined($$.caseBaseline) && ($It.value >= @("AKI Settings").ratio1 * $$.caseBaseline - @("AKI Settings").tolerance || $It.value >= $$.caseBaseline + @("AKI Settings").absRise - @("AKI Settings").tolerance)))), $It.observedAt), Map(@.uoEvidence, $It.observedAt), Map(Filter(@.rrtEvidence, IsDefined($$It.endedAt)), $It.endedAt)), $It))   # [F2] soft caseBaseline
: Attribute: recoveryFrom
:: SetValue: IsDefined($$.caseBaseline) ? First(OrderBy(Map(Filter(@.creatinineEvidence, $It.observedAt > $.lastAbnormalAt && Coalesce($$It.onRrt, false) == false), $It.observedAt), $It)) : First(OrderBy($($Model == "Model UrineOutput", patient == $.patient, stageUo == 0, observedAt > $.lastAbnormalAt).observedAt, $It))
# M9 (v2.9): the end is revoked if the hold window contains a deviation that became available after confirmation:
# the check is in SetValue (⊥ revokes the inferred value), hence no Immutable. The window is checked by separate queries:
# the case evidence is bounded by resolvedAt itself. Creatinine deviation — as in lastAbnormalAt (Ss7.2)
: Attribute: resolvedAt
:: SetValue: (IsDefined($$.recoveryFrom) && DateDiff(@("Sim Clock").now, $$.recoveryFrom) >= @("AKI Settings").resolutionHold && Count(Filter(@.rrtEvidence, IsUndefined($$It.endedAt) || $$It.endedAt > $.recoveryFrom)) == 0 && (IsUndefined($$.caseBaseline) || Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt > $.recoveryFrom, observedAt <= DateAdd($.recoveryFrom, @("AKI Settings").resolutionHold), onRrt == false, stageScr >= 1 || value >= @("AKI Settings").ratio1 * $.caseBaseline - @("AKI Settings").tolerance || value >= $.caseBaseline + @("AKI Settings").absRise - @("AKI Settings").tolerance)) == 0) && Count($($Model == "Model UrineOutput", patient == $.patient, stageUo >= 1, observedAt > $.recoveryFrom, observedAt <= DateAdd($.recoveryFrom, @("AKI Settings").resolutionHold))) == 0 && Count($($Model == "Model RRT", patient == $.patient, startedAt > $.recoveryFrom, startedAt <= DateAdd($.recoveryFrom, @("AKI Settings").resolutionHold))) == 0) ? $.recoveryFrom : undefined
# G3, Ss4: recommendations are derived facts; absence — only with a horizon by the clock
: Attribute: lastScrAt
:: SetValue: Last(OrderBy(Map(@.creatinineEvidence, $It.observedAt), $It))
: Relation: nephrotoxicActive
:: Condition: IsUndefined($$.resolvedAt)   # [O2]
:: SetValue: $($Model == "Model Nephrotoxic", patient == $.patient, startedAt <= @("Sim Clock").now, IsUndefined($$It.endedAt) == true || endedAt > @("Sim Clock").now)
: Attribute: recRepeatScr
:: Condition: IsUndefined($$.resolvedAt)   # [O2]
:: SetValue: IsUndefined($$.resolvedAt) && DateDiff(@("Sim Clock").now, $$.lastScrAt) > @("AKI Settings").window48h
: Attribute: recReviewNephrotoxics
:: SetValue: $$.stage >= 1 && Count($.nephrotoxicActive) > 0
: Attribute: recRRTEvaluation
:: SetValue: $$.stage == 3 && Count($.rrtEvidence) == 0
: Attribute: recMeasureWeight
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsUndefined($$It.weightKg) == true, availableAt < DateAdd(@("Sim Clock").now, -@("AKI Settings").recalcHorizon))) > 0 && Count($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true)) == 0   # [F5] absence — only after the horizon
# R7: projection for lists, read by no one
: Attribute: episodeStatus
:: SetValue: IsDefined($$.resolvedAt) ? "resolved" : "open"

# ---------- Layer 4: rule sources ----------
RuleSource: Model: Model RuleSource
: Permission: clinicalExpert   # [F8]
: Attribute: ruleRef
:: Permission: clinicalExpert
:: Immutable: 1
: Attribute: guideline
:: Permission: clinicalExpert
: Attribute: section
:: Permission: clinicalExpert
: Attribute: rationale
:: Permission: clinicalExpert
: Attribute: ruleVersion
:: Permission: clinicalExpert
: Act: acceptedBy
:: Permission: clinicalExpert

# ---------- Layer 5: reference implementation and annotation (fed only after the run) ----------
Conclusion: Model: Model Conclusion
: Permission: reference
: Permission: clinicalExpert
: Relation: patient
:: Permission: $.$Actor   # [F8] written only by the author of the conclusion
: Relation: akiCase
:: Permission: $.$Actor   # [F7] which case it refers to
: Attribute: conclusionKind
:: Permission: $.$Actor
: Attribute: value
:: Permission: $.$Actor   # stage (akiStage)
: Attribute: eventAt
:: Permission: $.$Actor   # [F7] onset/end moment (caseStart/caseEnd)
: Attribute: documentedAt
:: Permission: $.$Actor
```

Initial values (application file, replay mode). `recalcHorizon` = 2 h: that is how long we wait for a weighing before recommending it (`recMeasureWeight`). Since v2.10 it is only the recommendation horizon: urine output derivatives are not frozen, and a weight entered later revises them retroactively (document 16, M7, M2).

```bsl
Settings: Individual: AKI Settings
: Model: Model AKI Settings
: absRise: 0.3
: ratio1: 1.5
: ratio2: 2.0
: ratio3: 3.0
: scrAbs3: 4.0
: window48h: 172800
: window7d: 604800
: lookbackBaseline: 31536000
: uoWindow1: 21600
: uoWindow2: 43200
: uoWindow3: 86400
: uoThreshold1: 0.5
: uoThreshold3: 0.3
: resolutionHold: 172800
: baselinePolicy: min7d
: recalcHorizon: 7200

Clock: Individual: Sim Clock
: Model: Model Clock

RuleSource: Individual: R-stageScr
: Model: Model RuleSource
: ruleRef: Model Creatinine / stageScr
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2, table 2
: rationale: Stage by the ratio to the baseline, by the absolute threshold of 4.0 mg/dL with an acute rise
: ruleVersion: 1
```

`resolutionHold` is not taken from KDIGO: the guideline does not formalize resolution. It is an expert parameter, and its `RuleSource` refers to the expert's rationale (Ss7.2), not to a guideline item. Since v2.8 the end threshold is the KDIGO stage 1 criterion against the case baseline; `resolutionFactor` has been removed.

## 6. Replayer and time

The replayer is a Node script outside the model. It is responsible for T1 (clock) and T2 (feeding without the future) and uses the in-memory `eventflow-core` engine: the session actor switches between `feed` and `clock`, and the graph is created anew for each patient (D1). Implementation: [`replayer/replay.cjs`](../replayer/README.md): JSONL stream → graph per patient → JSON export with events linked to records; oracle mode, parameter override and parallel execution. The model is `model/aki-course.bsl`, initial values are `model/aki-init.bsl`.

```
for each patient:
    graph := new EventFlowStorage();  apply(application, replay); apply(initial values, replay)
    actor := feed;  write(Patient + outpatient history with availableAt < admittedAt)
    events := the patient's stream, sorted by availableAt
    t_prev := admittedAt
    for each group G with the same availableAt = t:
        actor := clock;  for each hour h in (t_prev, t):  write(Sim Clock.now := h)   # ticks
        actor := clock;  write(Sim Clock.now := t)
        actor := feed;   write(G)                         # authoring: gates and reactivity
        t_prev := t
    ticks up to dischargedAt + resolutionHold
    graph export (listEvents) → JSON with the model version and run parameters
```

- **Mode.** Data are written in authoring mode: gates are checked, subscriptions are recomputed at each step. Replay mode is only for the application and the initial values. Otherwise derived values would be computed over the full history. Checked at step 0.
- **Two timelines.** "Now" for the model is `Sim Clock.now`, that is, the availability time. KDIGO intervals are counted by `observedAt`. Therefore `recognizedAt − stageObservedAt` is the recognition delay introduced by the laboratory and the measurement rhythm (G4). At step 0 the delay matched the laboratory delay: 2 and 3 h.
- **Oracle run.** The same stream with `availableAt := observedAt` gives the recognition moment with instant availability of results. The difference between the two runs is the contribution of the availability delay, separate from the measurement rhythm.
- **Ticks** are needed by conditions that become true from the passage of time without new records: `resolvedAt`, `recRepeatScr`, and also the freezing of urine output derivatives. The step is 1 hour (a replayer parameter).
- **The ban on the future** is ensured by the replayer, not by model discipline. A control check after the run: no data event is fed earlier than its `availableAt` relative to the clock.
- **Speed** (model v2, 96 h of hourly urine output + creatinine every 12 h, ~1750 events): 8.5 s versus 113 s for the sketch. 10 days: 50 s; time per day grows linearly (0.5 → 9.8 s), total time moderately quadratically. Admissions are independent, so the run is parallelized across processes.

Example of a package for one group (fields in contract order):

```bsl
Observation: Individual: scr-P0042-0007
: Model: Model Creatinine
: patient: P0042
: observedAt: 2150-03-02T08:15:00.000Z
: availableAt: 2150-03-02T10:40:00.000Z
: setting: inpatient
: sourceRef: gen:P0042:7
: value: 1.9
```

## 7. Traceability: what a chain looks like

The inference "patient P1 has stage 2, recognized 03-03 15:00" is, in the graph, the event `stage = 2` on `AKI P1 N1`. The chain below was taken from the probe `probe/c.cjs` on model v2 and is unfolded by `Cause` and the explicit grounds relations:

```
stage = 2  (AKI P1 N1; basis = inferred; stageObservedAt 03-03 12:00; recognizedAt 03-03 15:00; delay 3 h)
 ├─ Cause: creatinineEvidence ∋ scr-3, scr-4
 ├─ Cause: scr-3.stageScr = 1;  scr-4.stageScr = 2
 │    scr-4.stageScr = 2
 │     ├─ Cause: ratio = 2.3, value = 2.3, absRiseMet = 1, n48h = 2, n7d = 3
 │     ├─ Cause: AKI Settings.ratio2 = 2.0, ratio3 = 3.0, scrAbs3 = 4.0      ← the threshold version is visible directly
 │     ├─ ratio = 2.3 ← value 2.3 / baseline 1.0 (method = min7d)
 │     │                 └─ baselineMin7d = 1.0 ← baselineObservation = scr-1 (1.0, 03-01 00:00)
 │     └─ absRiseMet ← rise48h = 1.2 ← priorMin48h = 1.1 ← priorMinObservation = scr-2 (1.1, 03-02 00:00)
 └─ RuleSource (by ruleRef "Model Creatinine / stageScr"): KDIGO 2012, 2.1.2; accepted by the expert; ruleVersion
```

How to read `Cause` (⚠1, D7):

- `Cause` receives **everything read**, including values from conditions: for `priorMinObservation` these are `observedAt`, `patient` and `value` of all candidates and the window parameter. Which observation is decisive is said only by the explicit relation (`priorMinObservation`, `baselineObservation`, `onsetObservation`, `onsetBoundObservation`, `weightObservation`). Therefore the chain for a human is built from them, and `Cause` is the full audit;
- in ternary expressions only the evaluated branch gets in;
- there are no model events and no `RuleSource` in `Cause`. The rule is shown next to the inference by `ruleRef`, the version by the run metadata.

The graph visualization module in the SPA UI (T8) shows event metadata by the identifiers from `Cause` and by the grounds relations: value, model, actor, time, linked `RuleSource`. For a report the same chain is exported as a table.

## 8. Domain validator (T4)

Checks run on the model file before each run. These are construction rules for the LLM, not a convention. Implementation: `model/validate.cjs` (`node model/validate.cjs`, from step 2 with the `--strict` flag). Before step 2, rule 3 produces warnings, because rule sources are filled in while the model is being built. The validator catches all violations of the v1 sketch and the test mutations for each rule:

1. Clinical models contain no `$.now` and `.$Date`; "now" is only `@("Sim Clock").now`.
2. Every `Observation` model has `observedAt` and `availableAt`, and writing `value` is closed by a `Condition` on their presence. Every `Intervention` model has `availableAt`, and writing `startedAt` is closed by a `Condition` on its presence. All of them are `Immutable`.
3. Every `SetValue` and `Condition` of clinical models has a `RuleSource` with a matching `ruleRef` and an `acceptedBy` act.
4. `$$$` is applied only to boolean facts that the model infers. Absence of an event is used only together with `Sim Clock` and a horizon parameter.
5. Expressions contain no numeric literals except 0, 1 and unit conversion (3600); everything else is `AKI Settings` parameters (R8).
6. No condition reads `episodeStatus` (R1). The mechanical check from the specification: `grep -cE "^:+ (Condition|Permission|SetRange|ValueCondition):.*\bepisodeStatus\b"` → 0.
7. Every derived number selected from a series (minimum, baseline, weight, onset) is accompanied by a relation to the selected observation (⚠1).
8. The first derivatives of an observation are closed by `Condition: IsDefined($$.value)`; window filters contain `IsDefined($$It.value) == true` (D3).
9. Removed in v2.10: window queries over frequent series were closed by a `recalcHorizon` condition (⚠7). After T-435 freezing is not needed for speed, and it prevented revision by a late record (document 16, M2).
10. String literals contain no `#`: it is read as the start of a comment.
11. A `Condition` does not compare the value of another rule's inference that the `SetValue` of the same property does not read: reads by `Condition` do not get into `Cause` (document 16, M6). Such a check is written in `SetValue` (`… ? value : undefined`). What stays in `Condition` is the one-time guard ("no case yet"), presence of the record's data, and checked readiness guards marked `# [ready]`. Level: warning.

## 9. Step 0 results

Step 0 was carried out in the in-memory engine (document 04). Model v2 in Sec. 5 takes all findings into account. The v2 checks are the probes `run`, `late`, `c`, `perf`, `step0` in `probe/` (`APP=app-v2.bsl INIT=init-v2.bsl node probe/<probe>.cjs`).

| ⚠ / D | What was found | What was done in v2 | Checked on v2 |
| --- | --- | --- | --- |
| ⚠1 | `Cause` contains everything read, not the decisive one | Explicit grounds relations are the main move | `priorMin48h` ← `priorMinObservation = scr-2` + its value |
| ⚠2 | Substitution into a BSL package works | — | The case is born with the correct `patient` |
| ⚠3, Ss1 | The actor of the case header is the initiator (D-159); no duplicates | Accepted for the PoC (Ss1); listener agent after the PoC | Header from `feed`, inferences from `engine` |
| ⚠4 | Windows and `DateDiff` work; `DateTime` is text | Format normalization is part of the adapter contract | — |
| ⚠5 | Nested properties on each transition work | `stageObservedAt` without `Immutable` (D6) | Stages 1 and 2 with their own moments |
| ⚠6 | A late result revises the onset and the derivatives | Revisions are measured by the last value in a package | Onset shifted to the late-available scr-3 |
| ⚠7 | 113 s for 96 h, quadratic growth | Freezing of urine output derivatives via `recalcHorizon` | 8.5 s for 96 h, 50 s for 10 days |
| ⚠8 | `MinOf` on an empty set is `⊥` | — | — |
| D1 | MCP does not write as `feed`/`clock`, the graph cannot be reset | Replayer on the in-memory engine; the stand is for the demonstration | All probes |
| D2 | "Unknown" was written as "no" | Fixed in the engine (D-182), no workaround needed | `scr-1`: `notAssessable`, no `stageScr` |
| D3 | Intermediate values inside a package | Line order is part of the contract; readiness conditions; counters `n48h`, `n7d` | For creatinine, `assessment` and `stageScr` are written once |
| D4 | False transition "to 0" | `stage` only when there is evidence | The first transition goes straight to 1 |
| D5 | Empty repeat case after resolution | Condition "later than the end of previous ones", label only on positives | A relapse gives N2 with a new onset; without a relapse there is no N2 |
| D6 | `stageObservedAt` was not revised | `Immutable` removed (also from `recognitionDelay`). Later also removed from `basis`: an RRT that has started makes an already established stage 3 observed | S-OLIG: `basis` of stage 3 `inferred` → `observed` after RRT start |
| D7 | No model events and no `RuleSource` in `Cause` | Ss9 and §7 corrected | — |
| D8 | Case only from creatinine | Birth and onset from creatinine, urine output and RRT | Oliguria: case at hour 44 instead of hour 84 |
| D9 | Weight "the latest as of now" | `weightObservation` at the time of observation | — |
| D10 | Definitions not reconciled with the reference implementation | Decisions below adopted; passed to the reference implementation | — |
| D11 | Noise in the history of `Multiple` relations | The assignment moment is the first appearance (§10) | — |
| D12 | Minor items | Intervention gates, shared method vocabulary, label only on positives | — |

**Decisions on definitions (D10)** — the same for the model and the prospective reference implementation; the expert confirms them at step 1:

- urine output is the mean over the window (as in mimic-code), the window is counted only when filled;
- anuria: mean urine output over 12 h equals zero → stage 3;
- the `min7d` baseline is rolling; for a case it is fixed in `caseBaseline` at the first positive creatinine;
- patients on chronic dialysis are excluded by the adapter and the reference implementation;
- the last negative creatinine is the onset bound (`onsetNotBefore`), but not evidence of the case.

The expert's answers (preliminary, before the clinician's signature) are in [07-expert-brief-step-1.md](07-expert-brief-step-1.md). All five decisions were accepted. D10.2 becomes a parameter; D10.3 allows revision of the episode baseline by a late result; D10.4 extends the codes and does not exclude a transition to dialysis dependence within this admission; D10.5 moves the left boundary to before admission if there are no normal values after admission. The changes to Ss2 (attribute "criterion"), Ss6 (median of outpatient values), Ss7.2 (episode end by stage 1 criteria and by the 6-hour urine output window) and Ss7.3 (reference to the previous episode) go into model v1 at step 2. The summary table is in the same document, section "Analysis of the answers".

**What remains open:**

- for urine output, the field `missing` still passes through an intermediate value inside a package. The analysis takes the last value of the package;
- a late result revises the moments of the current transition only. If the stage has already changed, the moments of the previous transition stay in the history as they were, and the case onset is revised. For G4 this is correct in meaning, but requires an explanation in the report;
- the listener agent `akimodel` for a clean Ss1 and a check on the stand via the UI (Apply, publication) are outside the PoC;
- **MIMIC demo (step 1):** the freezing condition with the clock on the urine output inferences themselves made each tick recheck all previous urine output hours. On long admissions with sparse urine output the cost grew as "ticks × hours". The freezing was moved into the one-time fact `uoFrozen`, twice as fast (73.8 → 32.7 s on patient M20321825) with the same inferences. It was also found there that a positive creatinine from a past admission gave birth to an empty case; birth is limited to observations after admission;
- the growth of time per day remains (≈ +1 s for each following day). The bottleneck is the evaluation of query filters at the case level (profile: `filterTruth`, `navigateProperty`). For admissions longer than 2 weeks, a separate measurement at step 1.

**Version 2.1 (6 November 2026).** Corrections from the check on the stand ([08-stand-model-check-report.md](08-stand-model-check-report.md), diff: `09-Изменения-модели-v2.1.diff`) were confirmed in the in-memory engine. They were checked in three ways: with the probe `probe/v21-checks.cjs` (the errors reproduce on v2, not on v2.1), with the step 0 probes (same result) and by comparing the final state of v2 and v2.1 on short datasets (`bench/`). Every discrepancy with v2 is explained by a correction:

| No. | Confirmed | What the comparison with v2 showed |
| --- | --- | --- |
| F1 | RRT after resolution does not reopen a closed case | M24181354: the episode does not close prematurely, no extra N2 |
| F2 | In v2 a case without urine output never resolved: `lastAbnormalAt` was not computed | P0091, M22413744, M24698912 now resolve; M24698912 has three episodes, as in the reference implementation |
| F4 | In v2 stage 3 from RRT sometimes had a negative recognition delay | M24181354: −97 200 s → 0; P0154: −6660 s → 2580 s |
| F5 | `recMeasureWeight` without a horizon | M22413744 (no ICU): 1 → 0 |
| F6 | Availability gates for urine output and weight | Probe: a record with `availableAt < observedAt` gives `E_VALUE_CONDITION` |
| F8 | Permissions: a case is created only by a package from `feed`, `RuleSource` only by the expert | Probe: `clock` → `E_PERMISSION`, `feed` → accepted; `feed` creating a `RuleSource` → `E_PERMISSION` |
| F9 | `caseBaselineObservation` is the explicit grounds of the case baseline | A new relation on all cases with creatinine |
| F10 | A positive creatinine in the hold window is also a deviation | M22942076: the early `recoveryFrom` no longer appears. Matches expert decision Ss7.2 |
| F11 | Tolerance `tolerance` for binary arithmetic | Probe: 0.9 → 1.2 within 24 h gives `absRiseMet` 0 → 1, stage 1 |
| O1, O4 | Birth gate without copies, the patient in the package via the path `@.patient.$Value` | Cases from all three sources and repeat N2 cases are the same; `patientLabel` is no longer written |
| O2 | Clock-based recommendations only on open cases | `nephrotoxicActive` and `recReviewNephrotoxics` are now fixed at the moment of resolution |

Time on short datasets: from −8 % to 0 (mostly due to O4). F3 (intermediate values of `stageUo` with a late weight) and proposals A1, A2 from the report have not been checked yet.

**Version 2.2 (6 November 2026): freezing of creatinine windows.** The one-time fact `scrFrozen` on creatinine works the same way as `uoFrozen`. It is set when more than `scrRecalcHorizon` (72 h) has passed by the clock since availability, after which the four window queries (`n48h`, `n7d`, `priorMinObservation`, `baselineObservation`) are no longer recomputed. Without freezing, these queries were recomputed on every event of the patient and on every tick, for history creatinines right up to discharge, and accounted for 89 % of the time of a long admission. Inferences on short datasets did not change (`bench/compare.cjs`: `history 0`). At first this change was credited with a speed-up of 17–87 %, but it came almost entirely from engine package B: the measurement was already on the new build. On the same engine, freezing gives 0 / −2 / −20 % (`bench/README.md`). The price: a late result revises the window only for creatinines that are not yet frozen; 72 h leaves a margin over the largest delay in the data (MIMIC: 23 h, synthetic data: 48 h). After Pp2 in the engine, freezing is not needed. **Removed in version 2.4.**

**Version 2.3 (6 November 2026): engine with packages A and B** ([10-engine-changes-results.md](10-engine-changes-results.md)). The model now requires `eventflow-core` no older than commit `528eb2ff` (D-183, D-184). What changed:

- the grounds relations (`priorMinObservation`, `baselineObservation`, `weightObservation`, `onsetObservation`, `onsetIntervention`, `onsetBoundObservation`, `caseBaselineObservation`) are written via `MinBy` / `MaxBy`;
- in `stageObservedAt`: `Union(a, b, c)`;
- in `onsetAt`: `IsUndefined(@.onsetIntervention.startedAt)` (Pp7);
- the outpatient baseline is `Median`, per expert decision Ss6.

On short datasets the inferences are the same, except `baselinePreAdmission` itself (median instead of mean; under the main policy `min7d` no one reads it). Time is the same. What the engine itself gave on model v2.1, without model changes:

- time −18 / −23 / −84 % on three datasets, inferences match completely;
- the `Cause` of `stageScr` no longer contains reads of the readiness condition (`n48h`, `n7d`, `baseline`, `baselineMin7d`): Pp4;
- the `Cause` of case properties contains the `openCase` of the observation that gave birth to it (Pp5);
- 1.6 % fewer `Cause` links (across all three datasets).

Not included:

- MDRD via `Pow` in the model. The decision "do not compute when there are signs of CKD" relies on diagnoses that are not in the stream, so the calculation stays in the adapter;
- `" #"` in the case label. The label `AKI P N1` is already used in the reference implementation and in the documents, and the change adds no meaning.

Thirteen places of strict reading inside collections, found by the engine's narrow rule (T-434.A1), were reviewed by hand. Apart from the fixed F2, none of them cuts off an inference where it is needed. The strict `$.stage`, `$.lastAbnormalAt`, `$.recoveryFrom` and `$.lowerLimit` are read only when the property already exists (a nested property of the stage, an `IsDefined` condition, `recoveryFrom` makes no sense without `lastAbnormalAt`), and `@("AKI Settings")` is always set.

**Version 2.4 (6 November 2026): no freezing of creatinine windows.** `scrFrozen` and `scrRecalcHorizon` were removed; the four window queries (`n48h`, `n7d`, `priorMinObservation`, `baselineObservation`) again have the condition `IsDefined($$.value)`. A late result now revises the windows of all creatinines without a horizon limit (probe `probe/scrfreeze-late.cjs`). The urine output freezing `uoFrozen` stays: engine B does not yet cut off urine output windows (T-435).

Measurement against v2.3 (`bench/compare.cjs`): the value history matches on all 21 admissions (`history 0`); only the `scrFrozen` events disappeared. Time 42.8 / 138.1 / 10.0 s versus 43.2 / 142.0 / 7.8 s: slightly faster on short datasets (fewer events), +28 % (+2.2 s) on the long admission.

**Version 2.5 (7 November 2026): case onset by series.** `onsetObservation` was a minimum over the union of creatinine and urine output, and every record of either series recomputed the whole query. Now the case has two relations, `onsetScrObservation` and `onsetUoObservation` (the minimum over its own series), and `onsetObservation` picks the earlier of the two; on equal time, creatinine. The meaning is the same: the value history matches on all 21 admissions (`history 0`); only the events of the two new relations were added. Time 33.0 / 86.7 / 10.2 s versus 35.9 / 100.3 / 11.1 s (−8 / −14 / −8 %, engine with package C and T-438). The condition "only on an open case" was checked and not adopted: beyond the separation of series it gives nothing, and a late result after resolution would stop shifting the onset.

**Version 2.10 (22 November 2026): no freezing of urine output** (document 16, M7, M2). `uoFrozen` was removed, like `scrFrozen` in v2.4: a weight entered later than a urine output hour revises `weightKg`, the windows and `stageUo` retroactively. The D9 definition "weight at the time of observation" does not depend on availability. The `recalcHorizon` horizon remains only for the recommendation `recMeasureWeight`. MIMIC demo: the normal run matched the oracle run on cases, onset and stages (previously: 4 admissions), time is the same (637 s versus 621 for v2.9).

What in the engine would simplify this model (recomputing a record to a fixed point, windows without recomputing all subscribers, the decisive observation in `Cause`, etc.) is collected in [05-engine-proposals.md](05-engine-proposals.md) with the probes `probe/engine-checks.cjs`.

The language gaps known from the operators reference remain:

- there is no `Pow`, so the estimated MDRD baseline is computed by the adapter and passed as `baselineImputed` with the method `imputed`; the formula is given in `RuleSource`;
- the median (`Median`) appeared in engine package A; since version 2.3 the outpatient baseline is the median;
- there are no functions "event A before event B within an interval" (T3). Windows are expressed by queries with `DateDiff`, and step 0 showed that this is enough: T3 is not needed before the model is built. `Seq` orders only the appearance of facts in the graph and is not used for clinical intervals (D-180).

## 10. Hypotheses → model elements → measurement

| Hypothesis | Model elements | What is measured (from the graph export) |
| --- | --- | --- |
| G1 Assignment | `creatinineEvidence`, `uoEvidence`, `lowerLimit`, `resolvedAt`, birth of a repeat case | Agreement of the case observations with the reference episode intervals; "wrong case" and "outside a case" errors. The assignment moment is the **first appearance** of the observation in the relation: the history of `Multiple` relations is noisy with removals and re-additions (D11) |
| G2 Stage and transition | `stageScr`, `stageUo`, `stage` (+`Cause`) | Kappa of the maximum stage; error of the first transition moment |
| G3 Dependence on history | `baselineObservation`/`method`, `priorMinObservation`, recommendations `rec*` | Counterfactual pairs: change of the inference and change of the grounds observation |
| G4 Two timelines | `stageObservedAt`, `recognizedAt`, `recognitionDelay`; oracle run | Distribution of the recognition delay and of the availability contribution |
| G5 Unknown ≠ negative | `assessment`, `missing`, `n48h`, `n7d`, `basis`, `recMeasureWeight` | Share of "not assessable" with the stated reason; false "not assessable" when data are present |
| G6 Reproducibility | `RuleSource` (`ruleVersion`, `acceptedBy`), change log | Number of iterations, rules and changes; share of rules with a source |
| G7 Onset estimate | `onsetBoundObservation`/`onsetNotBefore`, `onsetObservation`/`onsetAt` (creatinine, urine output, RRT) | Lag of `onsetNotBefore` and `onsetAt` relative to the true moment of the GFR drop from the generator (distribution); interval width; separately, the contribution of urine output to an earlier onset |

Revisions (G4, audit) are counted by the last value of a property within one write package: intermediate values inside a package are a consequence of line-by-line processing, not a revision (D3).
