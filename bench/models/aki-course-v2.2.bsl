# =====================================================================
# AKI Course PoC — модель v2.2 (BSL Kernel v6.1): v2.1 (исправления по docs/08: [F1]…[F11], [O1], [O2], [O4]) + заморозка окон креатинина scrFrozen.
# Проверена на стенде (docs/08) и в движке в памяти: probe/v21-checks.cjs, bench/ (сравнение с v2 — docs/02, разд. 9).
# Таблица узлов (метод BSL, разд. 11): узел — актор — на чём фиксируется — факты условия
#   Observation (рождение)          feed     —              —
#   value                           feed     наблюдение     observedAt и availableAt заданы
#   priorMinObservation … stageScr  engine   наблюдение     value задано; окно не старше scrRecalcHorizon
#   weightObservation … stageUo     engine   наблюдение     value задано; окно не старше recalcHorizon
#   openCase (BSL-пакет)            инициатор наблюдение    точечная стадия ≥ 1, нет открытого случая,
#                                                           наблюдение позже конца прежних случаев
#   AKICase.evidence, stage …       engine   случай         onsetAt задан
#   resolvedAt                      engine   случай         серия нормальных значений + горизонт по часам
#   Sim Clock.now                   clock    часы           монотонность
#   RuleSource.acceptedBy           expert   источник       —
# =====================================================================

# ---------- Концепты ----------
Concept: Individual: Patient
Concept: Individual: Observation
Concept: Individual: Intervention
Concept: Individual: AKICase
Concept: Individual: Clock
Concept: Individual: Settings
Concept: Individual: RuleSource
Concept: Individual: Conclusion

# ---------- Акторы и роли ----------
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

# ---------- Свойства (глобально) ----------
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

# параметры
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
Attribute: Individual: resolutionFactor
: DataType: Numeric
Attribute: Individual: resolutionHold
: DataType: Duration
Attribute: Individual: baselinePolicy
: DataType: EnumType
: AttributeValue: min7d
: AttributeValue: preAdmissionFirst
: AttributeValue: withImputed

# производные факты наблюдений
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

# случай
Relation: Individual: onsetObservation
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

# v2: явные основания чисел (⚠1), масса на момент наблюдения (Д9), начало по любому источнику (Д8)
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
Attribute: Individual: uoFrozen
: DataType: Boolean
Attribute: Individual: scrFrozen
: DataType: Boolean
Attribute: Individual: scrRecalcHorizon
: DataType: Duration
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

# источники правил и заключения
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


# ---------- Слой 0: параметры и часы ----------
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
: Attribute: resolutionFactor
:: Permission: clinicalExpert
: Attribute: resolutionHold
:: Permission: clinicalExpert
: Attribute: baselinePolicy
:: Permission: clinicalExpert
: Attribute: recalcHorizon
:: Permission: clinicalExpert
: Attribute: scrRecalcHorizon
:: Permission: clinicalExpert
: Attribute: tolerance
:: Permission: clinicalExpert

Clock: Model: Model Clock
: Permission: timekeeper
: Condition: Count($($Model == "Model Clock")) == 0
: Attribute: now
:: Permission: timekeeper
:: ValueCondition: IsUndefined($$.now) || $Input > $$.now

# ---------- Пациент ----------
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
:: SetValue: Avg($($Model == "Model Creatinine", patient == $CurrentIndividual, setting == "outpatient", observedAt < $.admittedAt, DateDiff($.admittedAt, $It.observedAt) <= @("AKI Settings").lookbackBaseline, DateDiff($.admittedAt, $It.observedAt) >= @("AKI Settings").window7d).value)

# ---------- Слой 1: креатинин ----------
# Порядок строк пакета — контракт адаптера (Д3): patient, observedAt, availableAt, setting, sourceRef, value.
# Производные считаются только после value; кандидаты окон — только наблюдения с value.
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
# Окна креатинина пересчитываются только в пределах scrRecalcHorizon от доступности, затем замораживаются
# однократным фактом scrFrozen (как uoFrozen): иначе каждое событие пациента и каждый тик пересчитывают окна
# всех прежних креатининов, включая историю до поступления (bench/README.md, профиль).
: Attribute: scrFrozen
:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)
:: SetValue: DateDiff(@("Sim Clock").now, $$.availableAt) > @("AKI Settings").scrRecalcHorizon ? true : undefined
:: Immutable: 1
# KDIGO: прирост ≥ 0,3 мг/дл за 48 ч; основание — конкретное наблюдение (⚠1)
: Attribute: n48h
:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h))
: Attribute: n7d
:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)
:: SetValue: Count($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window7d))
: Relation: priorMinObservation
:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)
:: SetValue: First(OrderBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h), $It.value))
: Attribute: priorMin48h
:: SetValue: @.priorMinObservation.value
: Attribute: rise48h
:: SetValue: $$.value - $$.priorMin48h
: Attribute: absRiseMet
:: SetValue: $$.rise48h >= @("AKI Settings").absRise - @("AKI Settings").tolerance   # [F11] допуск на двоичную арифметику
# KDIGO: рост ≥ 1,5 раза к исходному уровню за 7 дней; С6 — несколько методов
: Relation: baselineObservation
:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)
:: SetValue: First(OrderBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window7d), $It.value))
: Attribute: baselineMin7d
:: SetValue: @.baselineObservation.value
: Attribute: baseline
:: SetValue: @("AKI Settings").baselinePolicy == "min7d" ? $$.baselineMin7d : @("AKI Settings").baselinePolicy == "preAdmissionFirst" ? Coalesce(@@.patient.baselinePreAdmission, $$.baselineMin7d) : Coalesce(@@.patient.baselinePreAdmission, $$.baselineMin7d, @@.patient.baselineImputed)
:: Attribute: method
::: SetValue: (@("AKI Settings").baselinePolicy != "min7d" && IsDefined(@@.patient.baselinePreAdmission)) ? "preAdmission" : IsDefined($$.baselineMin7d) ? "min7d" : IsDefined($$.baseline) ? "imputed" : undefined
: Attribute: ratio
:: SetValue: $$.value / $$.baseline
# Г5: «неизвестно» ≠ «отрицательно». Д3: считаются, когда все выводимые входы уже выведены
: Attribute: assessment
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)
:: SetValue: (IsDefined($$.ratio) && IsDefined($$.absRiseMet)) ? "complete" : (IsDefined($$.ratio) || IsDefined($$.absRiseMet)) ? "partial" : "notAssessable"
: Attribute: missing
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)
:: SetValue: Map(["baseline", "prior48h"], (($It == "baseline" && IsUndefined($$.baseline)) || ($It == "prior48h" && IsUndefined($$.priorMin48h))) ? $It : undefined)
: Attribute: stageScr
:: Condition: IsDefined($$.n48h) && IsDefined($$.n7d) && ($$.n48h == 0 || IsDefined($$.absRiseMet)) && ($$.n7d == 0 || IsDefined($$.baselineMin7d)) && IsDefined($$.baseline) == IsDefined($$.ratio)
:: SetValue: (IsUndefined($$.ratio) && IsUndefined($$.absRiseMet)) ? undefined : (Coalesce($$.ratio, 0) >= @("AKI Settings").ratio3 - @("AKI Settings").tolerance || ($$.value >= @("AKI Settings").scrAbs3 && ($$$.absRiseMet == true || Coalesce($$.ratio, 0) >= @("AKI Settings").ratio1 - @("AKI Settings").tolerance))) ? 3 : Coalesce($$.ratio, 0) >= @("AKI Settings").ratio2 - @("AKI Settings").tolerance ? 2 : (Coalesce($$.ratio, 0) >= @("AKI Settings").ratio1 - @("AKI Settings").tolerance || $$$.absRiseMet == true) ? 1 : 0
# ---------- Слой 2: рождение случая (Д5): положительное, после поступления, нет открытого, позже конца прежних ----------
# история до поступления (до 365 дней) — только исходный уровень, случаев не рождает
: Attribute: caseLabel
:: Condition: $$.stageScr >= 1 && $$.observedAt > @@.patient.admittedAt && Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= $.observedAt)) == 0
:: SetValue: Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1))
# [O4] в шаблоне пакета — путь @.patient.$Value (док. 06, П5.2): patientLabel не нужен
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel
    : Model: Model AKICase
    : patient: @.patient.$Value

# ---------- Слой 1: диурез и масса тела ----------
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

# Производные диуреза пересчитываются только в пределах recalcHorizon от доступности (⚠7).
# Заморозка — однократный факт uoFrozen: часы читает только он, и только до установки.
# Условие с часами прямо на выводах заставляло каждый тик перепроверять все прежние часы диуреза.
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
: Attribute: uoFrozen
:: Condition: IsDefined($$.value) && IsUndefined($$.uoFrozen)
:: SetValue: DateDiff(@("Sim Clock").now, $$.availableAt) > @("AKI Settings").recalcHorizon ? true : undefined
:: Immutable: 1
# Д9: масса на момент наблюдения; если взвешиваний раньше нет — первое известное
: Relation: weightObservation
:: Condition: IsDefined($$.value) && IsUndefined($$.uoFrozen)
:: SetValue: Coalesce(Last(OrderBy($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt), $It.observedAt)), First(OrderBy($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true), $It.observedAt)))
: Attribute: weightKg
:: SetValue: @.weightObservation.value
# KDIGO: < 0,5 мл/кг/ч за 6 / 12 ч, < 0,3 мл/кг/ч за 24 ч или анурия 12 ч; среднее за окно; окно только заполненное
: Attribute: uo6h
:: Condition: IsDefined($$.value) && IsUndefined($$.uoFrozen)
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow1)) >= @("AKI Settings").uoWindow1 / 3600 ? Sum($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow1).value) / ($$.weightKg * @("AKI Settings").uoWindow1 / 3600) : undefined
: Attribute: uo12h
:: Condition: IsDefined($$.value) && IsUndefined($$.uoFrozen)
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow2)) >= @("AKI Settings").uoWindow2 / 3600 ? Sum($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow2).value) / ($$.weightKg * @("AKI Settings").uoWindow2 / 3600) : undefined
: Attribute: uo24h
:: Condition: IsDefined($$.value) && IsUndefined($$.uoFrozen)
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow3)) >= @("AKI Settings").uoWindow3 / 3600 ? Sum($($Model == "Model UrineOutput", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt, DateDiff($.observedAt, $It.observedAt) < @("AKI Settings").uoWindow3).value) / ($$.weightKg * @("AKI Settings").uoWindow3 / 3600) : undefined
: Attribute: missing
:: Condition: IsDefined($$.value) && IsUndefined($$.uoFrozen)
:: SetValue: Map(["weight", "uoWindow"], (($It == "weight" && IsUndefined($$.weightKg)) || ($It == "uoWindow" && IsDefined($$.weightKg) && IsUndefined($$.uo6h))) ? $It : undefined)
: Attribute: stageUo
:: SetValue: IsUndefined($$.uo6h) ? undefined : (Coalesce($$.uo24h, 1) < @("AKI Settings").uoThreshold3 || Coalesce($$.uo12h, 1) == 0) ? 3 : Coalesce($$.uo12h, 1) < @("AKI Settings").uoThreshold1 ? 2 : $$.uo6h < @("AKI Settings").uoThreshold1 ? 1 : 0
# Д8: олигурия тоже рождает случай
: Attribute: caseLabel
:: Condition: $$.stageUo >= 1 && $$.observedAt > @@.patient.admittedAt && Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= $.observedAt)) == 0
:: SetValue: Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1))
# [O4] в шаблоне пакета — путь @.patient.$Value (док. 06, П5.2): patientLabel не нужен
: Attribute: openCase
:: Condition: IsDefined($$.caseLabel) && Count($($Base == "AKICase", $Value == $.caseLabel)) == 0   # [O1]
:: Attribute: error
:: SetValue:
    AKICase: Individual: $.caseLabel
    : Model: Model AKICase
    : patient: @.patient.$Value

# ---------- Вмешательства (Д12: ворота на availableAt) ----------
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
# Д8: начало ЗПТ тоже рождает случай
: Attribute: caseLabel
:: Condition: IsDefined($$.startedAt) && $$.startedAt > @@.patient.admittedAt && Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= $.startedAt)) == 0
:: SetValue: Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1))
# [O4] в шаблоне пакета — путь @.patient.$Value (док. 06, П5.2): patientLabel не нужен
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

# ---------- Слой 3: случай ----------
AKICase: Model: Model AKICase
: Permission: dataFeed   # [F8] рождение — только пакетом от инициатора feed
: Relation: patient
:: Immutable: 1
# граница слева: конец предыдущего эпизода или поступление; вычисляется один раз
: Attribute: lowerLimit
:: SetValue: Coalesce(Last(OrderBy($($Base == "AKICase", patient == $.patient, IsDefined($$It.resolvedAt) == true).resolvedAt, $It)), @.patient.admittedAt)
:: Immutable: 1
# Д8: начало — первое положительное наблюдение (креатинин или диурез) или начало ЗПТ после границы
: Relation: onsetObservation
:: SetValue: First(OrderBy(Union($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, stageScr >= 1), $($Model == "Model UrineOutput", patient == $.patient, observedAt > $.lowerLimit, stageUo >= 1)), $It.observedAt))
: Relation: onsetIntervention
:: SetValue: First(OrderBy($($Model == "Model RRT", patient == $.patient, startedAt > $.lowerLimit), $It.startedAt))
: Attribute: onsetAt
:: SetValue: (IsUndefined($$.onsetIntervention) || (IsDefined($$.onsetObservation) && @.onsetObservation.observedAt <= @.onsetIntervention.startedAt)) ? @.onsetObservation.observedAt : @.onsetIntervention.startedAt
# граница начала: последний отрицательный креатинин перед началом — основание интервала, но не свидетельство случая (Д10)
: Relation: onsetBoundObservation
:: SetValue: Last(OrderBy($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, observedAt < $.onsetAt, stageScr == 0), $It.observedAt))
: Attribute: onsetNotBefore
:: SetValue: @.onsetBoundObservation.observedAt
# исходный уровень случая — у первого положительного креатинина; у чисто олигурического случая его нет
: Relation: caseBaselineObservation
:: SetValue: First(OrderBy($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, stageScr >= 1), $It.observedAt))
:: Immutable: 1
: Attribute: caseBaseline
:: SetValue: @.caseBaselineObservation.baseline   # [F9] основание — явное отношение
:: Immutable: 1
# Г1: отнесение — от начала до конца; диурез — только отклоняющиеся часы
: Relation: creatinineEvidence
:: SetValue: $($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.onsetAt, IsUndefined($$.resolvedAt) == true || observedAt <= $$.resolvedAt)
: Relation: uoEvidence
:: SetValue: $($Model == "Model UrineOutput", patient == $.patient, stageUo >= 1, observedAt >= $.onsetAt, IsUndefined($$.resolvedAt) == true || observedAt <= $$.resolvedAt)
: Relation: rrtEvidence
:: SetValue: $($Model == "Model RRT", patient == $.patient, startedAt > $.lowerLimit, IsUndefined($$.resolvedAt) == true || startedAt <= $$.resolvedAt)   # [F1]
# Г2: стадия; каждое новое значение — переход с основаниями. Д4: только при наличии свидетельств
: Attribute: stage
:: Condition: Count($.creatinineEvidence) + Count($.uoEvidence) + Count($.rrtEvidence) > 0
:: SetValue: Max(Max(Coalesce(MaxOf(Map(@.creatinineEvidence, $$It.stageScr)), 0), Coalesce(MaxOf(Map(@.uoEvidence, $$It.stageUo)), 0)), Count($.rrtEvidence) > 0 ? 3 : 0)
# basis пересматривается: начавшаяся ЗПТ делает уже установленную стадию 3 наблюдаемой; прежняя модальность остаётся в истории
:: Attribute: basis
::: SetValue: Count($.rrtEvidence) > 0 ? "observed" : Contains(Map(@.creatinineEvidence, $$It.baseline.method), "imputed") ? "default" : "inferred"
# Д6: момент по шкале наблюдения пересматривается поздним результатом; момент распознавания — нет
:: Attribute: stageObservedAt
::: SetValue: First(OrderBy(Union(Union(Map(Filter(@.creatinineEvidence, $$It.stageScr >= $.stage), $It.observedAt), Map(Filter(@.uoEvidence, $$It.stageUo >= $.stage), $It.observedAt)), $.stage == 3 ? Map(@.rrtEvidence, $It.startedAt) : []), $It))   # [F4]
:: Attribute: recognizedAt
::: SetValue: @("Sim Clock").now
::: Immutable: 1
:: Attribute: recognitionDelay
::: SetValue: DateDiff($.stage.recognizedAt, $.stage.stageObservedAt)
# С7: конец случая — серия нормальных значений, удержанная горизонт по часам, без ЗПТ
: Attribute: lastAbnormalAt
:: SetValue: Last(OrderBy(Union(Map(Filter(@.creatinineEvidence, Coalesce($$It.stageScr, 0) >= 1 || (IsDefined($$.caseBaseline) && $It.value > @("AKI Settings").resolutionFactor * $$.caseBaseline)), $It.observedAt), Map(@.uoEvidence, $It.observedAt)), $It))   # [F2] мягкий caseBaseline; [F10] положительный креатинин — тоже отклонение
: Attribute: recoveryFrom
:: SetValue: IsDefined($$.caseBaseline) ? First(OrderBy(Map(Filter(@.creatinineEvidence, $It.observedAt > $.lastAbnormalAt), $It.observedAt), $It)) : First(OrderBy($($Model == "Model UrineOutput", patient == $.patient, stageUo == 0, observedAt > $.lastAbnormalAt).observedAt, $It))
: Attribute: resolvedAt
:: Condition: IsDefined($$.recoveryFrom) && DateDiff(@("Sim Clock").now, $$.recoveryFrom) >= @("AKI Settings").resolutionHold && Count(Filter(@.rrtEvidence, IsUndefined($$It.endedAt) || $$It.endedAt > $.recoveryFrom)) == 0
:: SetValue: $.recoveryFrom
:: Immutable: 1
# Г3, С4: рекомендации — производные факты; отсутствие — только с горизонтом по часам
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
:: SetValue: Count($($Model == "Model UrineOutput", patient == $.patient, uoFrozen == true, IsUndefined($$It.weightKg) == true)) > 0 && Count($($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true)) == 0   # [F5] отсутствие — только после горизонта
# R7: проекция для списков, никем не читается
: Attribute: episodeStatus
:: SetValue: IsDefined($$.resolvedAt) ? "resolved" : "open"

# ---------- Слой 4: источники правил ----------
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

# ---------- Слой 5: эталон и разметка (подаются только после прогона) ----------
Conclusion: Model: Model Conclusion
: Permission: reference
: Permission: clinicalExpert
: Relation: patient
:: Permission: $.$Actor   # [F8] пишет только автор заключения
: Relation: akiCase
:: Permission: $.$Actor   # [F7] к какому случаю относится
: Attribute: conclusionKind
:: Permission: $.$Actor
: Attribute: value
:: Permission: $.$Actor   # стадия (akiStage)
: Attribute: eventAt
:: Permission: $.$Actor   # [F7] момент начала/конца (caseStart/caseEnd)
: Attribute: documentedAt
:: Permission: $.$Actor
