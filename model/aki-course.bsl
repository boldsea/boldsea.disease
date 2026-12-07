# =====================================================================
# AKI Course PoC — model v2.15 (BSL Kernel v6.1, eventflow-core with D-183/D-184, D-185): v2.1 (docs/08)
# + MinBy/MaxBy, Union(a, b, c), Median, path through an empty link in onsetAt (docs/10, v2.3); no freeze of creatinine windows (v2.4);
# case onset is the minimum over each series separately (v2.5); the stage check at case birth is in SetValue, not in Condition:
# birth grounds in Cause (v2.6, document 16, M6; values same as in v2.5); case grounds and case baseline
# are revised by a late result, ties in MinBy go to the earlier observedAt (v2.7, document 16, M1, M3);
# episode end per expert decision Ss7.2: stage 1 criteria against the case baseline, no creatinine on RRT (v2.8, M5);
# a confirmed end is revoked by a late result from the hold window, baseline grounds bounded by the end (v2.9, M9);
# no freeze of urine output derivatives: a late weight revises urine output hours retroactively (v2.10, M7, M2);
# tie-break in creatinine windows by a composite key instead of OrderBy, three times faster, same values (v2.11);
# inference from absence reads the search status (baselineSearch, weightSearch), episode end is the current inference and the act resolvedAtAct
# with a support status (v2.12, document 21, items 3.1, 3.3; values of earlier properties unchanged); recommendations of a resolved case
# are not frozen by Condition [O2] (v2.13, document 21, Sec. 4); weight at equal weighing time is chosen by label,
# not by arrival order (v2.14, document 22, T14; arrival-order permutation run, document 21, Sec. 4); the imputed
# baseline (MDRD at GFR 75) and the CKD sign are computed by the model, not the adapter: the adapter feeds age, sex and diagnosis codes
# available at discharge; order of baseline methods as the expert decided: min7d, outpatient, imputed
# (v2.15, document 21, Sec. 10); policy preAdmissionFirst renamed to withPreAdmission: the outpatient level
# comes after min7d, not first; the CKD sign (code) is separated from pre-admission creatinine (scrBeforeAdmission).
# Checked on the stand (docs/08) and in the in-memory engine: probe/v21-checks.cjs, bench/ (comparison with v2 — docs/02, Sec. 9).
# Node table (BSL method, Sec. 11): node — actor — what it is fixed on — condition facts
#   Observation (birth)             feed     —              —
#   value                           feed     observation    observedAt and availableAt set
#   priorMinObservation … stageScr  engine   observation    value set
#   weightObservation … stageUo     engine   observation    value set
#   openCase (BSL batch)            initiator observation   point stage ≥ 1, no open case,
#                                                           observation later than the end of earlier cases
#   AKICase.evidence, stage …       engine   case           onsetAt set
#   resolvedAt                      engine   case           run of normal values + clock horizon
#   resolvedAtAct (act, Immutable)  engine   case           resolvedAt set (Ye9.2)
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
# Ye4 (doc. 21, D-201): case birth batches are written by registry (` ~ registry`), not by the initiator feed
Actor: Individual: registry

Role: Individual: dataFeed
Role: Individual: timekeeper
Role: Individual: clinicalExpert
Role: Individual: reference
Role: Individual: caseRegistry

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
: Role: caseRegistry
:: Permission: supervisor

Organization: Individual: ThisOrganization
: Model: OrganizationModel
: dataFeed: feed
: timekeeper: clock
: clinicalExpert: expert
: reference: kdigoref
: caseRegistry: registry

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

Attribute: Individual: age
: DataType: Numeric

Attribute: Individual: sex
: DataType: EnumType
: AttributeValue: F
: AttributeValue: M

Attribute: Individual: code
: DataType: String

Attribute: Individual: icdVersion
: DataType: EnumType
: AttributeValue: 9
: AttributeValue: 10

Attribute: Individual: ckdSign
: DataType: Boolean

Attribute: Individual: scrBeforeAdmission
: DataType: Boolean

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
Attribute: Individual: mdrdEgfr
: DataType: Numeric
Attribute: Individual: mdrdK
: DataType: Numeric
Attribute: Individual: mdrdScrExp
: DataType: Numeric
Attribute: Individual: mdrdAgeExp
: DataType: Numeric
Attribute: Individual: mdrdFemale
: DataType: Numeric
Attribute: Individual: ckdCode10
: DataType: String
Attribute: Individual: ckdCode9
: DataType: String
Attribute: Individual: baselinePolicy
: DataType: EnumType
: AttributeValue: min7d
: AttributeValue: withPreAdmission
: AttributeValue: withImputed

# derived observation facts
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
Attribute: Individual: baselineSearch
: DataType: EnumType
: AttributeValue: found
: AttributeValue: absent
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
Attribute: Individual: weightSearch
: DataType: EnumType
: AttributeValue: found
: AttributeValue: absent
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
Attribute: Individual: resolvedAtAct
: DataType: DateTime
Attribute: Individual: resolvedAtActUnsupported
: DataType: Boolean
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

# v2: explicit grounds of numbers (⚠1), weight at observation time (D9), onset from any source (D8)
Attribute: Individual: primaryCopy
: DataType: Boolean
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
Attribute: Individual: scrTieScale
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
# M3 (v2.11): multiplier of the composite key "value × scrTieScale + seconds"; much larger than the window length in seconds
: Attribute: scrTieScale
:: Permission: clinicalExpert
# v2.15: GFR at which MDRD back-calculation gives the imputed baseline (KDIGO, 2.1.2; ADQI)
: Attribute: mdrdEgfr
:: Permission: clinicalExpert
# MDRD formula (IDMS, 175): GFR = mdrdK · Scr^mdrdScrExp · age^mdrdAgeExp · mdrdFemale (for women); CKD sign — codes ckdCode10, ckdCode9
: Attribute: mdrdK
:: Permission: clinicalExpert
: Attribute: mdrdScrExp
:: Permission: clinicalExpert
: Attribute: mdrdAgeExp
:: Permission: clinicalExpert
: Attribute: mdrdFemale
:: Permission: clinicalExpert
: Attribute: ckdCode10
:: Permission: clinicalExpert
: Attribute: ckdCode9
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
: Attribute: age
:: Permission: dataFeed
:: Immutable: 1
: Attribute: sex
:: Permission: dataFeed
:: Immutable: 1
# v2.15 (V.3, document 21, Sec. 10): CKD sign — code N18 (ICD-10) or 585 (ICD-9) in this or an earlier admission.
# Codes are assigned at discharge: before it the code of this admission is unknown, and the imputed baseline inferred at
# admission is revoked when the code arrives
: Attribute: ckdSign
# grounds "searched — not found": search codes are read from settings before the query, otherwise ckdSign = 0 without diagnosis records
# comes out with an empty Cause (rule 20 of the spec, class 2 of log Z4)
:: SetValue: IsDefined(@("AKI Settings").ckdCode10) && IsDefined(@("AKI Settings").ckdCode9) ? Count($($Model == "Model Diagnosis", patient == $CurrentIndividual, icdVersion == "10", StartsWith($It.code, @("AKI Settings").ckdCode10) == true)) + Count($($Model == "Model Diagnosis", patient == $CurrentIndividual, icdVersion == "9", StartsWith($It.code, @("AKI Settings").ckdCode9) == true)) > 0 : undefined
# past creatinine values: if there is measured history, the imputed baseline does not apply (V.3, expert edit 1)
: Attribute: scrBeforeAdmission
:: SetValue: Count($($Model == "Model Creatinine", patient == $CurrentIndividual, observedAt < $.admittedAt)) > 0
# v2.15: imputed baseline — MDRD back-calculation at GFR mdrdEgfr, no race coefficient, only without a CKD code
# and without pre-admission creatinine
# (KDIGO 2.1.2; expert decision Ss6, document 07). Previously computed by the adapter (document 21, Sec. 10)
: Attribute: baselineImputed
:: SetValue: $$.ckdSign == true || $$.scrBeforeAdmission == true || IsUndefined($$.age) || $$.age <= 0 || IsUndefined($$.sex) ? undefined : Pow(@("AKI Settings").mdrdEgfr / (@("AKI Settings").mdrdK * Pow($$.age, @("AKI Settings").mdrdAgeExp) * ($$.sex == "F" ? @("AKI Settings").mdrdFemale : 1)), 1 / @("AKI Settings").mdrdScrExp)
: Attribute: baselinePreAdmission
:: SetValue: Median($($Model == "Model Creatinine", patient == $CurrentIndividual, setting == "outpatient", observedAt < $.admittedAt, DateDiff($.admittedAt, $It.observedAt) <= @("AKI Settings").lookbackBaseline, DateDiff($.admittedAt, $It.observedAt) >= @("AKI Settings").window7d).value)

# ---------- Layer 1: creatinine ----------
# Batch line order is the adapter contract (D3): patient, observedAt, availableAt, setting, sourceRef, value.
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
# M3 (v2.11): of records with the same value and moment, one serves as grounds — the one with the smaller label; the rest are copies.
# A copy is visible as fact primaryCopy = no; a copy with a smaller label arriving later revises it
: Attribute: primaryCopy
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt == $.observedAt, value == $.value, $Value < $.$Value)) == 0
# KDIGO: rise ≥ 0.3 mg/dL within 48 h; grounds — a specific observation (⚠1)
: Attribute: n48h
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h))
: Attribute: n7d
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window7d))
# minimum over 48 h; on ties — the earlier observation (M3). Since v2.11 — by composite key "value × scrTieScale + seconds
# before the observation" over primary copies (primaryCopy): OrderBy (v2.7) woke the rule on earlier measurements at each new one (document 21, Sec. 9)
: Relation: priorMinObservation
:: Condition: IsDefined($$.value)
:: SetValue: MinBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, primaryCopy == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h), ($It.value) * @("AKI Settings").scrTieScale + DateDiff($It.observedAt, $.observedAt))
: Attribute: priorMin48h
:: SetValue: @.priorMinObservation.value
: Attribute: rise48h
:: SetValue: $$.value - $$.priorMin48h
: Attribute: absRiseMet
:: SetValue: $$.rise48h >= @("AKI Settings").absRise - @("AKI Settings").tolerance   # [F11] tolerance for binary arithmetic
# KDIGO: rise ≥ 1.5 times the baseline within 7 days; Ss6 — several methods; on ties — the earlier observation
# (M3; composite key since v2.11, as for priorMinObservation)
: Relation: baselineObservation
:: Condition: IsDefined($$.value)
:: SetValue: MinBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, primaryCopy == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window7d), ($It.value) * @("AKI Settings").scrTieScale + DateDiff($It.observedAt, $.observedAt))
: Attribute: baselineMin7d
:: SetValue: @.baselineObservation.value
: Attribute: baseline
# v2.15: order per expert decision Ss6 (document 07): min7d if there is a measurement within 7 days; then outpatient; then imputed
:: SetValue: @("AKI Settings").baselinePolicy == "min7d" ? $$.baselineMin7d : @("AKI Settings").baselinePolicy == "withPreAdmission" ? Coalesce($$.baselineMin7d, @@.patient.baselinePreAdmission) : Coalesce($$.baselineMin7d, @@.patient.baselinePreAdmission, @@.patient.baselineImputed)
:: Attribute: method
::: SetValue: IsDefined($$.baselineMin7d) ? "min7d" : (@("AKI Settings").baselinePolicy != "min7d" && IsDefined(@@.patient.baselinePreAdmission)) ? "preAdmission" : IsDefined($$.baseline) ? "imputed" : undefined
: Attribute: ratio
:: SetValue: $$.value / $$.baseline
# Ye1b (document 21, item 3.1): "searched and not found" is a status value. Baseline is found if the 7-day window has a measurement (n7d)
# or the patient supplied it per policy; for absent, Cause holds n7d = 0 (window bounds) and the policy, not an empty baseline slot
: Attribute: baselineSearch
:: Condition: IsDefined($$.n7d)
:: SetValue: ((@("AKI Settings").baselinePolicy != "min7d" && IsDefined(@@.patient.baselinePreAdmission)) || $$.n7d > 0 || (@("AKI Settings").baselinePolicy != "min7d" && @("AKI Settings").baselinePolicy != "withPreAdmission" && IsDefined(@@.patient.baselineImputed))) ? "found" : "absent"
# G5: "unknown" ≠ "negative". D3: computed when all inferable inputs have been inferred.
# Ye1b: read the lower layer's search statuses — baselineSearch and n48h (measurements found within 48 h), not empty ratio and priorMin48h
: Attribute: assessment
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio) && IsDefined($$.baselineSearch)   # [ready] readiness guard: window empty or inference computed
:: SetValue: ($$.baselineSearch == "found" && $$.n48h > 0) ? "complete" : ($$.baselineSearch == "found" || $$.n48h > 0) ? "partial" : "notAssessable"
: Attribute: missing
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio) && IsDefined($$.baselineSearch)   # [ready] readiness guard: window empty or inference computed
:: SetValue: Map(["baseline", "prior48h"], (($It == "baseline" && $$.baselineSearch == "absent") || ($It == "prior48h" && $$.n48h == 0)) ? $It : undefined)
: Attribute: stageScr
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)   # [ready] readiness guard: window empty or inference computed
:: SetValue: (IsUndefined($$.ratio) && IsUndefined($$.absRiseMet)) ? undefined : (Coalesce($$.ratio, 0) >= @("AKI Settings").ratio3 - @("AKI Settings").tolerance || ($$.value >= @("AKI Settings").scrAbs3 && ($$$.absRiseMet == true || Coalesce($$.ratio, 0) >= @("AKI Settings").ratio1 - @("AKI Settings").tolerance))) ? 3 : Coalesce($$.ratio, 0) >= @("AKI Settings").ratio2 - @("AKI Settings").tolerance ? 2 : (Coalesce($$.ratio, 0) >= @("AKI Settings").ratio1 - @("AKI Settings").tolerance || $$$.absRiseMet == true) ? 1 : 0
# Ss7.2 (M5): creatinine taken during RRT is not counted for episode end
: Attribute: onRrt
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model RRT", patient == $.patient, startedAt <= $.observedAt, IsUndefined($$It.endedAt) == true || endedAt >= $.observedAt)) > 0
# ---------- Layer 2: case birth (D5): positive, after admission, no open case, later than the end of earlier ones ----------
# pre-admission history (up to 365 days) — baseline only, gives birth to no cases
: Attribute: caseLabel
# M6: stage is the birth grounds, hence in SetValue (in Cause); Condition holds only "no case yet"
:: Condition: Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= DateAdd($.observedAt, -@("AKI Settings").resolutionHold))) == 0
:: SetValue: $$.stageScr >= 1 && $$.observedAt > @@.patient.admittedAt ? Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1)) : undefined
# [O4] the batch template uses path @.patient.$Value (doc. 06, Pp5.2): patientLabel not needed
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel ~ registry
    : Model: Model AKICase ~ registry
    : patient: @.patient.$Value ~ registry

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

# M7, M2 (v2.10): urine output derivatives are not frozen (like creatinine windows since v2.4): weight entered after a urine output hour
# revises it retroactively — D9 "weight at observation time" does not depend on availability. Before v2.10 the hours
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
# D9: weight at observation time; if there are no earlier weighings — the first known one
# T14 (v2.14): at equal weighing time — by label (OrderBy by $Value), otherwise the choice depended on arrival order
: Relation: weightObservation
:: Condition: IsDefined($$.value)
:: SetValue: Coalesce(MaxBy(OrderBy($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt), $It.$Value), $It.observedAt), MinBy(OrderBy($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true), $It.$Value), $It.observedAt))
: Attribute: weightKg
:: SetValue: @.weightObservation.value
# Ye1b (document 21, item 3.1): weight is found if the patient has at least one weighing (same query as the second branch of
# weightObservation); for absent, Cause holds the record's patient, not an empty weightKg slot
: Attribute: weightSearch
:: Condition: IsDefined($$.value)
:: SetValue: Count($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true)) > 0 ? "found" : "absent"
# KDIGO: < 0.5 mL/kg/h over 6 / 12 h, < 0.3 mL/kg/h over 24 h or anuria for 12 h; mean over the window; filled window only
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
:: SetValue: Map(["weight", "uoWindow"], (($It == "weight" && $$.weightSearch == "absent") || ($It == "uoWindow" && IsDefined($$.weightKg) && IsUndefined($$.uo6h))) ? $It : undefined)
: Attribute: stageUo
:: SetValue: IsUndefined($$.uo6h) ? undefined : (Coalesce($$.uo24h, 1) < @("AKI Settings").uoThreshold3 || Coalesce($$.uo12h, 1) == 0) ? 3 : Coalesce($$.uo12h, 1) < @("AKI Settings").uoThreshold1 ? 2 : $$.uo6h < @("AKI Settings").uoThreshold1 ? 1 : 0
# D8: oliguria also gives birth to a case
: Attribute: caseLabel
# M6: stage is the birth grounds, hence in SetValue (in Cause); Condition holds only "no case yet"
:: Condition: Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= DateAdd($.observedAt, -@("AKI Settings").resolutionHold))) == 0
:: SetValue: $$.stageUo >= 1 && $$.observedAt > @@.patient.admittedAt ? Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1)) : undefined
# [O4] the batch template uses path @.patient.$Value (doc. 06, Pp5.2): patientLabel not needed
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel ~ registry
    : Model: Model AKICase ~ registry
    : patient: @.patient.$Value ~ registry

# ---------- Diagnoses (v2.15): ICD code of the admission; observedAt — admission, availableAt — discharge (code assigned then) ----------
Observation: Model: Model Diagnosis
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
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: icdVersion
:: Permission: dataFeed
:: Immutable: 1
: Attribute: code
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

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
# [O4] the batch template uses path @.patient.$Value (doc. 06, Pp5.2): patientLabel not needed
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel ~ registry
    : Model: Model AKICase ~ registry
    : patient: @.patient.$Value ~ registry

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
# [F8] birth only via a birth batch from actor registry (Ye4, D-201); the data feed does not create cases
: Permission: caseRegistry
: Relation: patient
:: Immutable: 1
# left bound: end of the previous episode or admission; computed once. Immutable stays (M1): without it the query
# would pick up resolvedAt of this and later episodes. A new case is born only after the earlier one's hold window (M9), so
# revocation of the earlier episode's end by a late result from its hold window does not affect the new case's bound
: Attribute: lowerLimit
:: SetValue: Coalesce(Last(OrderBy($($Base == "AKICase", patient == $.patient, IsDefined($$It.resolvedAt) == true).resolvedAt, $It)), @.patient.admittedAt)
:: Immutable: 1
# D8: onset — the first positive observation (creatinine or urine output) or RRT start after the bound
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
# onset bound: the last negative creatinine before onset — grounds of the interval, but not case evidence (D10)
: Relation: onsetBoundObservation
:: SetValue: MaxBy($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, observedAt < $.onsetAt, stageScr == 0), $It.observedAt)
: Attribute: onsetNotBefore
:: SetValue: @.onsetBoundObservation.observedAt
# case baseline — at the first positive creatinine; a purely oliguric case has none.
# M1 (v2.7): no Immutable — a late result that becomes the first positive revises the grounds and the baseline.
# M9 (v2.9): grounds are taken from creatinineEvidence, i.e. bounded on the right by the episode end, like all queries
# from which the end itself is inferred: otherwise a positive creatinine of the next period becomes grounds of this episode
: Relation: caseBaselineObservation
:: SetValue: MinBy(Filter(@.creatinineEvidence, $$It.stageScr >= 1), $It.observedAt)
: Attribute: caseBaseline
:: SetValue: @.caseBaselineObservation.baseline   # [F9] grounds — an explicit relation
# G1: assignment — from onset to end; urine output — only deviating hours
: Relation: creatinineEvidence
:: SetValue: $($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.onsetAt, IsUndefined($$.resolvedAt) == true || observedAt <= $$.resolvedAt)
: Relation: uoEvidence
:: SetValue: $($Model == "Model UrineOutput", patient == $.patient, stageUo >= 1, observedAt >= $.onsetAt, IsUndefined($$.resolvedAt) == true || observedAt <= $$.resolvedAt)
: Relation: rrtEvidence
:: SetValue: $($Model == "Model RRT", patient == $.patient, startedAt > $.lowerLimit, IsUndefined($$.resolvedAt) == true || startedAt <= $$.resolvedAt)   # [F1]
# G2: stage; each new value is a transition with grounds. D4: only when evidence exists
: Attribute: stage
:: Condition: Count($.creatinineEvidence) + Count($.uoEvidence) + Count($.rrtEvidence) > 0
:: SetValue: Max(Max(Coalesce(MaxOf(Map(@.creatinineEvidence, $$It.stageScr)), 0), Coalesce(MaxOf(Map(@.uoEvidence, $$It.stageUo)), 0)), Count($.rrtEvidence) > 0 ? 3 : 0)
# basis is revised: RRT that has started makes an already set stage 3 observed; the earlier modality stays in history
# Ye1b (document 21, item 3.1): "inferred" reads the evidence the stage is inferred from — for a urine-output-only case that is uoEvidence
:: Attribute: basis
::: SetValue: Count($.rrtEvidence) > 0 ? "observed" : Contains(Map(@.creatinineEvidence, $$It.baseline.method), "imputed") ? "default" : (Count($.creatinineEvidence) + Count($.uoEvidence) > 0) ? "inferred" : undefined
# D6: the moment on the observation scale is revised by a late result; the recognition moment is not
:: Attribute: stageObservedAt
::: SetValue: First(OrderBy(Union(Map(Filter(@.creatinineEvidence, $$It.stageScr >= $.stage), $It.observedAt), Map(Filter(@.uoEvidence, $$It.stageUo >= $.stage), $It.observedAt), $.stage == 3 ? Map(@.rrtEvidence, $It.startedAt) : []), $It))   # [F4]
:: Attribute: recognizedAt
::: SetValue: @("Sim Clock").now
::: Immutable: 1
:: Attribute: recognitionDelay
::: SetValue: DateDiff($.stage.recognizedAt, $.stage.stageObservedAt)
# Ss7: case end — a run of normal values held for the clock horizon, without RRT.
# Ss7.2 (expert, document 07; v2.8, M5): creatinine is a deviation while the stage 1 criterion against the case baseline holds
# (at least ratio1 × caseBaseline or caseBaseline + absRise) or it is positive itself [F10]; creatinine on RRT is not counted;
# RRT end is also a deviation, so the hold is counted no earlier than RRT end
: Attribute: lastAbnormalAt
:: SetValue: Last(OrderBy(Union(Map(Filter(@.creatinineEvidence, Coalesce($$It.onRrt, false) == false && (Coalesce($$It.stageScr, 0) >= 1 || (IsDefined($$.caseBaseline) && ($It.value >= @("AKI Settings").ratio1 * $$.caseBaseline - @("AKI Settings").tolerance || $It.value >= $$.caseBaseline + @("AKI Settings").absRise - @("AKI Settings").tolerance)))), $It.observedAt), Map(@.uoEvidence, $It.observedAt), Map(Filter(@.rrtEvidence, IsDefined($$It.endedAt)), $It.endedAt)), $It))   # [F2] soft caseBaseline
: Attribute: recoveryFrom
:: SetValue: IsDefined($$.caseBaseline) ? First(OrderBy(Map(Filter(@.creatinineEvidence, $It.observedAt > $.lastAbnormalAt && Coalesce($$It.onRrt, false) == false), $It.observedAt), $It)) : First(OrderBy($($Model == "Model UrineOutput", patient == $.patient, stageUo == 0, observedAt > $.lastAbnormalAt).observedAt, $It))
# M9 (v2.9): the end is revoked if the hold window has a deviation that became available after confirmation:
# the check is in SetValue (⊥ revokes the inferred value), hence no Immutable. The window is checked by separate queries:
# case evidence is bounded by resolvedAt itself. Creatinine deviation — as in lastAbnormalAt (Ss7.2)
: Attribute: resolvedAt
:: SetValue: (IsDefined($$.recoveryFrom) && DateDiff(@("Sim Clock").now, $$.recoveryFrom) >= @("AKI Settings").resolutionHold && Count(Filter(@.rrtEvidence, IsUndefined($$It.endedAt) || $$It.endedAt > $.recoveryFrom)) == 0 && (IsUndefined($$.caseBaseline) || Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt > $.recoveryFrom, observedAt <= DateAdd($.recoveryFrom, @("AKI Settings").resolutionHold), onRrt == false, stageScr >= 1 || value >= @("AKI Settings").ratio1 * $.caseBaseline - @("AKI Settings").tolerance || value >= $.caseBaseline + @("AKI Settings").absRise - @("AKI Settings").tolerance)) == 0) && Count($($Model == "Model UrineOutput", patient == $.patient, stageUo >= 1, observedAt > $.recoveryFrom, observedAt <= DateAdd($.recoveryFrom, @("AKI Settings").resolutionHold))) == 0 && Count($($Model == "Model RRT", patient == $.patient, startedAt > $.recoveryFrom, startedAt <= DateAdd($.recoveryFrom, @("AKI Settings").resolutionHold))) == 0) ? $.recoveryFrom : undefined
# Ye9.2 (document 21, item 3.3): resolvedAt is the current inference, read by evidence and case birth; resolvedAtAct is the act:
# an end, once declared, holds (Immutable). resolvedAtActUnsupported is the act's support status: the current end is revoked
# (IsDeleted, D-203; clearing event in Cause) or shifted. Read by no one — for export and audit
: Attribute: resolvedAtAct
:: SetValue: $.resolvedAt
:: Immutable: 1
: Attribute: resolvedAtActUnsupported
:: Condition: IsDefined($$.resolvedAtAct)
:: SetValue: IsDeleted($$.resolvedAt) || $$.resolvedAt != $$.resolvedAtAct
# G3, Ss4: recommendations are derived facts; absence only with a clock horizon
: Attribute: lastScrAt
:: SetValue: Last(OrderBy(Map(@.creatinineEvidence, $It.observedAt), $It))
# [O2] a resolved case does not read the clock. Since v2.13 (document 21, Sec. 4) the check is in SetValue, not in Condition:
# a Condition that became false froze the last value (a resolved case kept active nephrotoxics),
# and the inference depended on arrival order. Now the end revokes the relation (⊥) and gives recRepeatScr = no with grounds resolvedAt
: Relation: nephrotoxicActive
:: SetValue: IsUndefined($$.resolvedAt) ? $($Model == "Model Nephrotoxic", patient == $.patient, startedAt <= @("Sim Clock").now, IsUndefined($$It.endedAt) == true || endedAt > @("Sim Clock").now) : undefined
: Attribute: recRepeatScr
:: SetValue: IsUndefined($$.resolvedAt) && DateDiff(@("Sim Clock").now, $$.lastScrAt) > @("AKI Settings").window48h
: Attribute: recReviewNephrotoxics
:: SetValue: $$.stage >= 1 && Count($.nephrotoxicActive) > 0
: Attribute: recRRTEvaluation
:: SetValue: $$.stage == 3 && Count($.rrtEvidence) == 0
: Attribute: recMeasureWeight
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsUndefined($$It.weightKg) == true, availableAt < DateAdd(@("Sim Clock").now, -@("AKI Settings").recalcHorizon))) > 0 && Count($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true)) == 0   # [F5] absence only after the horizon
# R7: projection for lists, read by no one.
# Ye1b (document 21, item 3.1): "open" rests on the last deviation (or onset if no deviation has a moment),
# after which the end is not confirmed; a revoked end puts a clearing event in Cause (D-203)
: Attribute: episodeStatus
:: SetValue: IsDefined($$.resolvedAt) ? "resolved" : (IsDefined($$.lastAbnormalAt) || IsDefined($$.onsetAt)) ? "open" : undefined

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

# ---------- Layer 5: reference and labelling (fed only after the run) ----------
Conclusion: Model: Model Conclusion
: Permission: reference
: Permission: clinicalExpert
: Relation: patient
:: Permission: $.$Actor   # [F8] written only by the conclusion's author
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
