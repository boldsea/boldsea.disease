# =====================================================================
# Sepsis-3 — model v1.5 (document 14, R3; v1.5 — culture at equal collection time by label, sepsisWithoutRenal without Condition freeze, document 22, T14, T15; v1.4 — inference from absence reads the search status: ventilationSearch, renalSearch, document 21, item 3.1; v1.3 — competing explanation of the renal increase, chosen by order in time, document 17, Ph10; v1.2 — on equal MinBy / MaxBy keys the earlier observation, document 16, M3; v1.1 — case birth grounds and inIcu in SetValue, document 16, M6). BSL Kernel v6.1, eventflow-core with Let (T-434.E, b36a4751).
# Definitions: Singer et al. 2016 (Sepsis-3: suspected infection + acute SOFA increase ≥ 2),
# Seymour et al. 2016 (suspicion: antibiotic and culture; SOFA window from −48 to +24 h around suspicion),
# SOFA table (Vincent et al. 1996). The mimic-code code and reference/sepsis were not read while writing (knowledge firewall, document 14, Sec. 4).
#
# Loaded as the third batch after the AKI model and the record layer:
#   replay.cjs --with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl
# Record models (layer sepsis-records.bsl) are extended with inferences here: properties are added to the same models.
# AKI records (creatinine, urine output) are not extended — the model only reads them (K2: shared observations).
#
# Node table: node — actor — where it is recorded — condition facts
#   coagScore, liverScore            engine   observation         value defined
#   fio2Observation … respScore      engine   blood gas           value defined
#   gcsTotal, cnsScore               engine   GCS (motor)         value defined
#   cardioScore                      engine   infusion            value defined
#   cultureBefore … suspicionAt      engine   antibiotic          startedAt defined
#   window, worst obs., scores       engine   antibiotic          suspicionAt defined
#   sepsisStatus                     engine   antibiotic          all components computed
#   openSepsis (BSL batch)           initiator antibiotic        sepsisStatus = met, no case
#   SepsisCase.onsetSuspicion …      engine   case                —
#
# Model assumptions (not clinical rules; document 14, K6, K7):
#   [S1] baseline component score — the best score over baselineLookback before the window; no data — the “baseline zero” assumption,
#        flagged (baselineAssumed), not silent;
#   [S2] a component with no data in the window is “not assessable”; “no sepsis” is not inferred while a component is not assessable;
#   [S3] GCS at “No Response-ETT” (intubated) is not assessable, not 15;
#   [S4] increase is per component; a negative component increase = 0;
#   [S5] competing explanation of the renal increase — an AKI case that began before the SOFA window and had not ended by its start;
#   [S6] choice between explanations — by order in time: AKI ongoing at the SOFA window start — the renal increase is explained by AKI
#        (known dysfunction before infection, Singer 2016), otherwise — sepsis. Both hypotheses remain events (v1.3, Ph10).
# =====================================================================

# ---------- Concepts ----------
Concept: Individual: SepsisCase

# ---------- Properties ----------
# parameters
Attribute: Individual: cultureBeforeWindow
: DataType: Duration
Attribute: Individual: cultureAfterWindow
: DataType: Duration
Attribute: Individual: sofaBefore
: DataType: Duration
Attribute: Individual: sofaAfter
: DataType: Duration
Attribute: Individual: fio2Lookback
: DataType: Duration
Attribute: Individual: baselineLookback
: DataType: Duration
Attribute: Individual: sepsisDelta
: DataType: Integer
Attribute: Individual: mapThreshold
: DataType: Numeric
Attribute: Individual: tieScale
: DataType: Numeric

# observation scores
Attribute: Individual: coagScore
: DataType: Integer
Attribute: Individual: liverScore
: DataType: Integer
Relation: Individual: fio2Observation
: Range: Observation
Attribute: Individual: pfRatio
: DataType: Numeric
Relation: Individual: ventilationAtGas
: Range: Intervention
Attribute: Individual: ventilationSearch
: DataType: EnumType
: AttributeValue: found
: AttributeValue: absent
Attribute: Individual: ventilated
: DataType: Boolean
Attribute: Individual: respScore
: DataType: Integer
Relation: Individual: gcsEyeObservation
: Range: Observation
Relation: Individual: gcsVerbalObservation
: Range: Observation
Attribute: Individual: gcsUnable
: DataType: Boolean
Attribute: Individual: gcsTotal
: DataType: Integer
Attribute: Individual: cnsScore
: DataType: Integer
Attribute: Individual: cardioScore
: DataType: Integer

# suspicion
Relation: Individual: cultureBefore
: Range: Observation
Relation: Individual: cultureAfter
: Range: Observation
Relation: Individual: pairCulture
: Range: Observation
Attribute: Individual: suspicionAt
: DataType: DateTime
Attribute: Individual: suspicionRecognizedAt
: DataType: DateTime
Attribute: Individual: inIcu
: DataType: Boolean

# SOFA window and worst observations
Attribute: Individual: sofaWindowStart
: DataType: DateTime
Attribute: Individual: sofaWindowEnd
: DataType: DateTime
Relation: Individual: worstPlatelets
: Range: Observation
Relation: Individual: worstBilirubin
: Range: Observation
Relation: Individual: worstCreatinine
: Range: Observation
Relation: Individual: worstUrine
: Range: Observation
Relation: Individual: worstGas
: Range: Observation
Relation: Individual: worstMap
: Range: Observation
Relation: Individual: worstVasopressor
: Range: Intervention
Relation: Individual: worstGcs
: Range: Observation

# component scores in the window; undefined — not assessable [S2]
Attribute: Individual: sofaResp
: DataType: Integer
Attribute: Individual: sofaCoag
: DataType: Integer
Attribute: Individual: sofaLiver
: DataType: Integer
Attribute: Individual: sofaCardio
: DataType: Integer
Attribute: Individual: sofaCns
: DataType: Integer
Attribute: Individual: sofaRenal
: DataType: Integer
# baseline scores [S1] and their grounds
Relation: Individual: baseCoagObservation
: Range: Observation
Relation: Individual: baseLiverObservation
: Range: Observation
Relation: Individual: baseCreatinineObservation
: Range: Observation
Relation: Individual: baseGasObservation
: Range: Observation
Relation: Individual: baseGcsObservation
: Range: Observation
Relation: Individual: baseMapObservation
: Range: Observation
Attribute: Individual: baseResp
: DataType: Integer
Attribute: Individual: baseCoag
: DataType: Integer
Attribute: Individual: baseLiver
: DataType: Integer
Attribute: Individual: baseCardio
: DataType: Integer
Attribute: Individual: baseCns
: DataType: Integer
Attribute: Individual: baseRenal
: DataType: Integer
Attribute: Individual: renalSearch
: DataType: EnumType
: AttributeValue: found
: AttributeValue: absent
Attribute: Individual: renalDelta
: DataType: Integer
Attribute: Individual: sofaDelta
: DataType: Integer
Attribute: Individual: sofaDeltaMeasured
: DataType: Integer
Attribute: Individual: sofaWorstTotal
: DataType: Integer
Attribute: Individual: sofaUnknown
: DataType: String
: Multiple: 1
Attribute: Individual: baselineAssumed
: DataType: String
: Multiple: 1
Attribute: Individual: sepsisStatus
: DataType: EnumType
: AttributeValue: met
: AttributeValue: notMet
: AttributeValue: notAssessable
Attribute: Individual: sepsisLabel
: DataType: String
Attribute: Individual: openSepsis
: DataType: BSL

# case
Relation: Individual: onsetSuspicion
: Range: Intervention
Attribute: Individual: sepsisOnsetAt
: DataType: DateTime
Attribute: Individual: sepsisRecognizedAt
: DataType: DateTime
Attribute: Individual: sepsisRecognitionDelay
: DataType: Duration
Attribute: Individual: dependsOnAssumedBaseline
: DataType: Boolean
Relation: Individual: renalAlternative
: Range: AKICase
Attribute: Individual: sofaDeltaWithoutRenal
: DataType: Integer
Attribute: Individual: sepsisWithoutRenal
: DataType: Boolean
Relation: Individual: renalBySepsis
: Range: Intervention
Relation: Individual: renalAlternativeEnded
: Range: AKICase
Attribute: Individual: renalAttribution
: DataType: EnumType
: AttributeValue: sepsis
: AttributeValue: aki
Attribute: Individual: sofaDeltaAttributed
: DataType: Integer
Attribute: Individual: sepsisUnderAttribution
: DataType: Boolean

# ---------- Layer 0: parameters ----------
Settings: Model: Model Sepsis Settings
: Permission: clinicalExpert
: Condition: Count($($Model == "Model Sepsis Settings")) == 0
: Attribute: cultureBeforeWindow
:: Permission: clinicalExpert
: Attribute: cultureAfterWindow
:: Permission: clinicalExpert
: Attribute: sofaBefore
:: Permission: clinicalExpert
: Attribute: sofaAfter
:: Permission: clinicalExpert
: Attribute: fio2Lookback
:: Permission: clinicalExpert
: Attribute: baselineLookback
:: Permission: clinicalExpert
: Attribute: sepsisDelta
:: Permission: clinicalExpert
: Attribute: mapThreshold
:: Permission: clinicalExpert
: Attribute: tieScale
:: Permission: clinicalExpert

# ---------- Layer 1: observation scores (SOFA table) ----------
# coagulation: platelets ×10³/µL
Observation: Model: Model Platelets
: Attribute: coagScore
:: Condition: IsDefined($$.value)
:: SetValue: $$.value < 20 ? 4 : $$.value < 50 ? 3 : $$.value < 100 ? 2 : $$.value < 150 ? 1 : 0   # [SOFA]

# liver: bilirubin, mg/dL
Observation: Model: Model Bilirubin
: Attribute: liverScore
:: Condition: IsDefined($$.value)
:: SetValue: $$.value >= 12 ? 4 : $$.value >= 6 ? 3 : $$.value >= 2 ? 2 : $$.value >= 1.2 ? 1 : 0   # [SOFA]

# respiration: PaO2/FiO2; 3 and 4 — only with respiratory support (invasive mechanical ventilation at the time of the gas)
Observation: Model: Model PaO2
: Let: ["vent", $($Model == "Model Ventilation", patient == $.patient, flag == "invasive", startedAt <= $.observedAt, IsUndefined($$It.endedAt) == true || endedAt >= $.observedAt)]
: Relation: fio2Observation
:: Condition: IsDefined($$.value)
:: SetValue: MaxBy($($Model == "Model FiO2", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("Sepsis Settings").fio2Lookback), $It.observedAt)
: Attribute: pfRatio
:: SetValue: $$.value / @.fio2Observation.value
: Relation: ventilationAtGas
:: Condition: IsDefined($$.value)
:: SetValue: First(&vent)
# Ye1b (document 21, item 3.1): “searched and not found” is a status value; for absent, Cause holds the search bounds (the gas time),
# not an empty ventilationAtGas slot. ventilated reads the status, not the relation
: Attribute: ventilationSearch
:: Condition: IsDefined($$.value)
:: SetValue: Count(&vent) > 0 ? "found" : "absent"
: Attribute: ventilated
:: Condition: IsDefined($$.ventilationSearch)
:: SetValue: $$.ventilationSearch == "found"
: Attribute: respScore
:: Condition: IsDefined($$.ventilated)
:: SetValue: IsUndefined($$.pfRatio) ? undefined : ($$.ventilated == true && $$.pfRatio < 100) ? 4 : ($$.ventilated == true && $$.pfRatio < 200) ? 3 : $$.pfRatio < 300 ? 2 : $$.pfRatio < 400 ? 1 : 0   # [SOFA]

# CNS: GCS sum over three components at one moment; “No Response-ETT” — not assessable [S3]
Observation: Model: Model GCS Motor
: Relation: gcsEyeObservation
:: Condition: IsDefined($$.value)
:: SetValue: First($($Model == "Model GCS Eye", patient == $.patient, IsDefined($$It.value) == true, observedAt == $.observedAt))
: Relation: gcsVerbalObservation
:: Condition: IsDefined($$.value)
:: SetValue: First($($Model == "Model GCS Verbal", patient == $.patient, IsDefined($$It.value) == true, observedAt == $.observedAt))
: Attribute: gcsUnable
:: Condition: IsDefined($$.gcsVerbalObservation)
:: SetValue: IsDefined(@.gcsVerbalObservation.flag) && @.gcsVerbalObservation.flag == "unable"   # without flag the comparison would give U (3VL), not F
: Attribute: gcsTotal
:: Condition: IsDefined($$.gcsUnable)
:: SetValue: ($$.gcsUnable == true || IsUndefined(@.gcsEyeObservation.value) || IsUndefined(@.gcsVerbalObservation.value)) ? undefined : $$.value + @.gcsEyeObservation.value + @.gcsVerbalObservation.value
: Attribute: cnsScore
:: SetValue: $$.gcsTotal >= 15 ? 0 : $$.gcsTotal >= 13 ? 1 : $$.gcsTotal >= 10 ? 2 : $$.gcsTotal >= 6 ? 3 : 4   # [SOFA]

# cardiovascular: vasopressors, µg/kg/min; phenylephrine and vasopressin are not in the SOFA table
Intervention: Model: Model Vasopressor
: Attribute: cardioScore
:: Condition: IsDefined($$.value)
:: SetValue: $$.drug == "dopamine" ? ($$.value > 15 ? 4 : $$.value > 5 ? 3 : $$.value > 0 ? 2 : undefined) : ($$.drug == "norepinephrine" || $$.drug == "epinephrine") ? ($$.value > 0.1 ? 4 : $$.value > 0 ? 3 : undefined) : ($$.drug == "dobutamine" && $$.value > 0) ? 2 : undefined   # [SOFA]

# ---------- Layer 2: suspected infection and SOFA in the window — on the antibiotic record ----------
Intervention: Model: Model Antibiotic
: Let: ["cx", $($Model == "Model Culture", patient == $.patient, IsDefined($$It.observedAt) == true)]
: Let: ["plt", $($Model == "Model Platelets", patient == $.patient, IsDefined($$It.coagScore) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["bil", $($Model == "Model Bilirubin", patient == $.patient, IsDefined($$It.liverScore) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["scr", $($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["uo", $($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.uo24h) == true, IsDefined($$It.weightKg) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["gas", $($Model == "Model PaO2", patient == $.patient, IsDefined($$It.respScore) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["map", $($Model == "Model MAP", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["vaso", $($Model == "Model Vasopressor", patient == $.patient, IsDefined($$It.cardioScore) == true, startedAt <= $.sofaWindowEnd, IsUndefined($$It.endedAt) == true || endedAt >= $.sofaWindowStart)]
: Let: ["gcs", $($Model == "Model GCS Motor", patient == $.patient, IsDefined($$It.cnsScore) == true, observedAt >= $.sofaWindowStart, observedAt <= $.sofaWindowEnd)]
: Let: ["since", DateAdd($.sofaWindowStart, -@("Sepsis Settings").baselineLookback)]
# pair: a culture within cultureBeforeWindow before the antibiotic (the earliest) or within cultureAfterWindow after;
# at equal collection time — by label (T14, v1.5): otherwise the choice depended on arrival order
: Relation: cultureBefore
:: Condition: IsDefined($$.startedAt)
:: SetValue: MinBy(OrderBy(Filter(&cx, $It.observedAt < $.startedAt && DateDiff($.startedAt, $It.observedAt) <= @("Sepsis Settings").cultureBeforeWindow), $It.$Value), $It.observedAt)
: Relation: cultureAfter
:: Condition: IsDefined($$.startedAt)
:: SetValue: MinBy(OrderBy(Filter(&cx, $It.observedAt >= $.startedAt && DateDiff($It.observedAt, $.startedAt) <= @("Sepsis Settings").cultureAfterWindow), $It.$Value), $It.observedAt)
: Relation: pairCulture
:: SetValue: Coalesce($$.cultureBefore, $$.cultureAfter)
# suspicion time — the earlier of the two; assigned retroactively when the second element of the pair arrives (K3)
: Attribute: suspicionAt
:: SetValue: IsDefined($$.cultureBefore) ? @.cultureBefore.observedAt : IsDefined($$.cultureAfter) ? $$.startedAt : undefined
:: Attribute: suspicionRecognizedAt
::: SetValue: @("Sim Clock").now
::: Immutable: 1
: Attribute: inIcu
:: SetValue: IsUndefined($$.suspicionAt) ? undefined : Count($($Model == "Model ICUStay", patient == $.patient, startedAt <= $.startedAt, IsUndefined($$It.endedAt) == true || endedAt > $.startedAt)) > 0
# SOFA window
: Attribute: sofaWindowStart
:: SetValue: DateAdd($$.suspicionAt, -@("Sepsis Settings").sofaBefore)
: Attribute: sofaWindowEnd
:: SetValue: DateAdd($$.suspicionAt, @("Sepsis Settings").sofaAfter)
# worst observation of each component in the window — the grounds of the score. On equal values — the earlier (M3): key — value × tieScale
# plus (MinBy) or minus (MaxBy) seconds from the window start; tieScale is much larger than the window length, so the order of values does not change
: Relation: worstPlatelets
:: SetValue: MinBy(&plt, ($It.value) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, $.sofaWindowStart))
: Relation: worstBilirubin
:: SetValue: MaxBy(&bil, ($It.value) * @("Sepsis Settings").tieScale - DateDiff($It.observedAt, $.sofaWindowStart))
: Relation: worstCreatinine
:: SetValue: MaxBy(&scr, ($It.value) * @("Sepsis Settings").tieScale - DateDiff($It.observedAt, $.sofaWindowStart))
: Relation: worstUrine
:: SetValue: MinBy(&uo, ($It.uo24h * $It.weightKg) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, $.sofaWindowStart))
: Relation: worstGas
:: SetValue: MaxBy(&gas, ($It.respScore) * @("Sepsis Settings").tieScale - DateDiff($It.observedAt, $.sofaWindowStart))
: Relation: worstMap
:: SetValue: MinBy(&map, ($It.value) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, $.sofaWindowStart))
: Relation: worstVasopressor
:: SetValue: MaxBy(&vaso, ($It.cardioScore) * @("Sepsis Settings").tieScale - DateDiff($It.startedAt, $.sofaWindowStart))
: Relation: worstGcs
:: SetValue: MaxBy(&gcs, ($It.cnsScore) * @("Sepsis Settings").tieScale - DateDiff($It.observedAt, $.sofaWindowStart))
# scores in the window; undefined — not assessable [S2]
: Attribute: sofaResp
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: @.worstGas.respScore
: Attribute: sofaCoag
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: @.worstPlatelets.coagScore
: Attribute: sofaLiver
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: @.worstBilirubin.liverScore
: Attribute: sofaCardio
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: IsDefined(@.worstVasopressor.cardioScore) ? @.worstVasopressor.cardioScore : IsDefined(@.worstMap.value) ? (@.worstMap.value < @("Sepsis Settings").mapThreshold ? 1 : 0) : undefined
: Attribute: sofaCns
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: @.worstGcs.cnsScore
# renal: creatinine (observations shared with AKI) or daily urine output from uo24h of the AKI model (mL/kg/h × weight × 24)
: Attribute: sofaRenal
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: IsUndefined(@.worstCreatinine.value) && IsUndefined(@.worstUrine.uo24h) ? undefined : Max(IsDefined(@.worstCreatinine.value) ? (@.worstCreatinine.value >= 5 ? 4 : @.worstCreatinine.value >= 3.5 ? 3 : @.worstCreatinine.value >= 2 ? 2 : @.worstCreatinine.value >= 1.2 ? 1 : 0) : 0, IsDefined(@.worstUrine.uo24h) ? (@.worstUrine.uo24h * @.worstUrine.weightKg * 24 < 200 ? 4 : @.worstUrine.uo24h * @.worstUrine.weightKg * 24 < 500 ? 3 : 0) : 0)   # [SOFA]
# baseline scores — the best score before the window over baselineLookback [S1]; grounds — relation to the chosen observation; on ties — the earlier (M3, key as for the worst)
: Relation: baseCoagObservation
:: Condition: IsDefined($$.sofaWindowStart)
:: SetValue: MinBy($($Model == "Model Platelets", patient == $.patient, IsDefined($$It.coagScore) == true, observedAt < $.sofaWindowStart, observedAt >= &since), ($It.coagScore) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, &since))
: Attribute: baseCoag
:: SetValue: @.baseCoagObservation.coagScore
: Relation: baseLiverObservation
:: Condition: IsDefined($$.sofaWindowStart)
:: SetValue: MinBy($($Model == "Model Bilirubin", patient == $.patient, IsDefined($$It.liverScore) == true, observedAt < $.sofaWindowStart, observedAt >= &since), ($It.liverScore) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, &since))
: Attribute: baseLiver
:: SetValue: @.baseLiverObservation.liverScore
: Relation: baseCreatinineObservation
:: Condition: IsDefined($$.sofaWindowStart)
:: SetValue: MinBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.sofaWindowStart, observedAt >= &since), ($It.value) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, &since))
: Attribute: baseRenal
:: SetValue: @.baseCreatinineObservation.value >= 5 ? 4 : @.baseCreatinineObservation.value >= 3.5 ? 3 : @.baseCreatinineObservation.value >= 2 ? 2 : @.baseCreatinineObservation.value >= 1.2 ? 1 : 0   # [SOFA]
: Relation: baseGasObservation
:: Condition: IsDefined($$.sofaWindowStart)
:: SetValue: MinBy($($Model == "Model PaO2", patient == $.patient, IsDefined($$It.respScore) == true, observedAt < $.sofaWindowStart, observedAt >= &since), ($It.respScore) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, &since))
: Attribute: baseResp
:: SetValue: @.baseGasObservation.respScore
: Relation: baseGcsObservation
:: Condition: IsDefined($$.sofaWindowStart)
:: SetValue: MinBy($($Model == "Model GCS Motor", patient == $.patient, IsDefined($$It.cnsScore) == true, observedAt < $.sofaWindowStart, observedAt >= &since), ($It.cnsScore) * @("Sepsis Settings").tieScale + DateDiff($It.observedAt, &since))
: Attribute: baseCns
:: SetValue: @.baseGcsObservation.cnsScore
: Relation: baseMapObservation
:: Condition: IsDefined($$.sofaWindowStart)
:: SetValue: MaxBy($($Model == "Model MAP", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.sofaWindowStart, observedAt >= &since), ($It.value) * @("Sepsis Settings").tieScale - DateDiff($It.observedAt, &since))
: Attribute: baseCardio
:: SetValue: IsUndefined(@.baseMapObservation.value) ? undefined : @.baseMapObservation.value < @("Sepsis Settings").mapThreshold ? 1 : 0
# increase [S4]; assessable components — those with a score in the window
: Attribute: renalSearch
# Ye1b (document 21, item 3.1): no renal measurements in the window — a status value; for absent, Cause holds the window bounds
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: Count(&scr) + Count(&uo) > 0 ? "found" : "absent"
: Attribute: renalDelta
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: $$.renalSearch == "absent" ? 0 : IsUndefined($$.sofaRenal) ? 0 : Max(0, $$.sofaRenal - Coalesce($$.baseRenal, 0))
: Attribute: sofaDelta
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: (IsDefined($$.sofaResp) ? Max(0, $$.sofaResp - Coalesce($$.baseResp, 0)) : 0) + (IsDefined($$.sofaCoag) ? Max(0, $$.sofaCoag - Coalesce($$.baseCoag, 0)) : 0) + (IsDefined($$.sofaLiver) ? Max(0, $$.sofaLiver - Coalesce($$.baseLiver, 0)) : 0) + (IsDefined($$.sofaCardio) ? Max(0, $$.sofaCardio - Coalesce($$.baseCardio, 0)) : 0) + (IsDefined($$.sofaCns) ? Max(0, $$.sofaCns - Coalesce($$.baseCns, 0)) : 0) + $$.renalDelta
# increase only over components with a measured baseline score (K6: what remains without the “baseline zero” assumption)
: Attribute: sofaDeltaMeasured
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: (IsDefined($$.sofaResp) && IsDefined($$.baseResp) ? Max(0, $$.sofaResp - $$.baseResp) : 0) + (IsDefined($$.sofaCoag) && IsDefined($$.baseCoag) ? Max(0, $$.sofaCoag - $$.baseCoag) : 0) + (IsDefined($$.sofaLiver) && IsDefined($$.baseLiver) ? Max(0, $$.sofaLiver - $$.baseLiver) : 0) + (IsDefined($$.sofaCardio) && IsDefined($$.baseCardio) ? Max(0, $$.sofaCardio - $$.baseCardio) : 0) + (IsDefined($$.sofaCns) && IsDefined($$.baseCns) ? Max(0, $$.sofaCns - $$.baseCns) : 0) + (IsDefined($$.sofaRenal) && IsDefined($$.baseRenal) ? Max(0, $$.sofaRenal - $$.baseRenal) : 0)
# sum of worst scores without subtracting the baseline (as “SOFA ≥ 2” is usually counted); for comparison
: Attribute: sofaWorstTotal
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: Coalesce($$.sofaResp, 0) + Coalesce($$.sofaCoag, 0) + Coalesce($$.sofaLiver, 0) + Coalesce($$.sofaCardio, 0) + Coalesce($$.sofaCns, 0) + Coalesce($$.sofaRenal, 0)
: Attribute: sofaUnknown
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: Map(["respiration", "coagulation", "liver", "cardiovascular", "cns", "renal"], (($It == "respiration" && IsUndefined($$.sofaResp)) || ($It == "coagulation" && IsUndefined($$.sofaCoag)) || ($It == "liver" && IsUndefined($$.sofaLiver)) || ($It == "cardiovascular" && IsUndefined($$.sofaCardio)) || ($It == "cns" && IsUndefined($$.sofaCns)) || ($It == "renal" && IsUndefined($$.sofaRenal))) ? $It : undefined)
: Attribute: baselineAssumed
:: Condition: IsDefined($$.sofaWindowEnd)
:: SetValue: Map(["respiration", "coagulation", "liver", "cardiovascular", "cns", "renal"], (($It == "respiration" && Coalesce($$.sofaResp, 0) > 0 && IsUndefined($$.baseResp)) || ($It == "coagulation" && Coalesce($$.sofaCoag, 0) > 0 && IsUndefined($$.baseCoag)) || ($It == "liver" && Coalesce($$.sofaLiver, 0) > 0 && IsUndefined($$.baseLiver)) || ($It == "cardiovascular" && Coalesce($$.sofaCardio, 0) > 0 && IsUndefined($$.baseCardio)) || ($It == "cns" && Coalesce($$.sofaCns, 0) > 0 && IsUndefined($$.baseCns)) || ($It == "renal" && Coalesce($$.sofaRenal, 0) > 0 && IsUndefined($$.baseRenal))) ? $It : undefined)
# Sepsis-3: increase ≥ sepsisDelta; “no” — only if all components are assessed [S2]
: Attribute: sepsisStatus
:: Condition: IsDefined($$.sofaDelta)
:: SetValue: $$.sofaDelta >= @("Sepsis Settings").sepsisDelta ? "met" : Count($.sofaUnknown) > 0 ? "notAssessable" : "notMet"
# ---------- Layer 3: sepsis case birth — first antibiotic with met, patient has no case ----------
: Attribute: sepsisLabel
# M6: the status is the birth grounds, so it is in SetValue (in Cause); in Condition — only “no case yet”
:: Condition: Count($($Base == "SepsisCase", patient == $.patient)) == 0
:: SetValue: $$.sepsisStatus == "met" ? Concat("SEPSIS ", @.patient.$Value) : undefined
: Attribute: openSepsis
:: Condition: IsDefined($$.sepsisLabel) && Count($($Base == "SepsisCase", $Value == $.sepsisLabel)) == 0
:: Attribute: error
:: SetValue:
    SepsisCase: Individual: $.sepsisLabel ~ registry
    : Model: Model SepsisCase ~ registry
    : patient: @.patient.$Value ~ registry

# ---------- Layer 4: sepsis case ----------
SepsisCase: Model: Model SepsisCase
# birth — only by the birth batch from the registry actor (as AKICase; Ye4, D-201)
: Permission: caseRegistry
: Relation: patient
:: Immutable: 1
# onset — the earliest suspicion that meets the criterion; revised if an earlier suspicion meets it later;
# at equal suspicion time — the earlier-started antibiotic, then by label (M3)
: Relation: onsetSuspicion
:: SetValue: MinBy(OrderBy(OrderBy($($Model == "Model Antibiotic", patient == $.patient, sepsisStatus == "met"), $It.$Value), $It.startedAt), $It.suspicionAt)
: Attribute: sepsisOnsetAt
:: SetValue: @.onsetSuspicion.suspicionAt
:: Attribute: sepsisRecognizedAt
::: SetValue: @("Sim Clock").now
::: Immutable: 1
:: Attribute: sepsisRecognitionDelay
::: SetValue: DateDiff($.sepsisOnsetAt.sepsisRecognizedAt, $.sepsisOnsetAt)
: Attribute: sofaDelta
:: SetValue: @.onsetSuspicion.sofaDelta
# K6: the inference rests only on the “baseline zero” assumption
: Attribute: dependsOnAssumedBaseline
:: SetValue: @.onsetSuspicion.sofaDeltaMeasured < @("Sepsis Settings").sepsisDelta
# K7 [S5]: an AKI case that began before the SOFA window and had not ended by its start — the second explanation of the renal increase.
# v1.3 (Ph10): AKI that ended before the window does not explain the renal increase in the window; at equal onset — by label (M3)
: Relation: renalAlternative
:: SetValue: MinBy(OrderBy($($Base == "AKICase", patient == $.patient, onsetAt < @.onsetSuspicion.sofaWindowStart, IsUndefined($$It.resolvedAt) == true || resolvedAt >= @.onsetSuspicion.sofaWindowStart), $It.$Value), $It.onsetAt)
# Ph10: first hypothesis — the renal increase is part of sepsis organ dysfunction; grounds — the onset suspicion with the renal increase
: Relation: renalBySepsis
:: SetValue: @.onsetSuspicion.renalDelta > 0 ? $$.onsetSuspicion : undefined
# Ph10: AKI that began before the window and ended by its start is a rejected explanation: grounds for choosing “sepsis”
: Relation: renalAlternativeEnded
:: SetValue: MaxBy(OrderBy($($Base == "AKICase", patient == $.patient, onsetAt < @.onsetSuspicion.sofaWindowStart, resolvedAt < @.onsetSuspicion.sofaWindowStart), $It.$Value), $It.resolvedAt)
# Ph10 [S6]: choice by order in time; Cause holds both hypotheses and the rejected AKI, if there was one.
# AKI ongoing at the window start — the increase is explained by AKI; ended before the window or absent — sepsis
: Attribute: renalAttribution
:: SetValue: IsDefined($$.renalBySepsis) ? (IsDefined($$.renalAlternative) ? "aki" : (IsDefined($$.renalAlternativeEnded) ? "sepsis" : "sepsis")) : undefined
# increase and Sepsis-3 criterion under the chosen explanation: with “aki” the renal increase is not counted
: Attribute: sofaDeltaAttributed
:: SetValue: IsDefined($$.renalAttribution) && $$.renalAttribution == "aki" ? $$.sofaDeltaWithoutRenal : $$.sofaDelta
: Attribute: sepsisUnderAttribution
:: SetValue: $$.sofaDeltaAttributed >= @("Sepsis Settings").sepsisDelta
: Attribute: sofaDeltaWithoutRenal
:: SetValue: @.onsetSuspicion.sofaDelta - @.onsetSuspicion.renalDelta
# T15 (v1.5): the condition is in SetValue (⊥ revokes), as [O2] in AKI v2.13: in Condition the value froze when the explanation disappeared
: Attribute: sepsisWithoutRenal
:: SetValue: IsDefined($$.renalAlternative) && @.onsetSuspicion.renalDelta > 0 ? $$.sofaDeltaWithoutRenal >= @("Sepsis Settings").sepsisDelta : undefined
