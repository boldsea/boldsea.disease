# =====================================================================
# Проба плюральности (документ 14, Р0): вторая модель на том же графе, что модель ОПП v2.5.
# Загружается отдельным пакетом (replay.cjs --with), модель ОПП не правится.
# Заглушка будущей модели сепсиса:
#   - свой триггер (Model ProbeTrigger — как будущие антибиотик / посев) рождает свой случай;
#   - случай читает те же наблюдения креатинина, что и ОПП (общие события feed), — почечный компонент SOFA;
#   - случай читает вывод модели ОПП (AKICase) — заготовка конкурирующего объяснения.
# Клинического смысла нет: только механизм.
# =====================================================================

Concept: Individual: RenalProbeCase

# ---------- свойства ----------
Attribute: Individual: probeLabel
: DataType: String
Attribute: Individual: openProbe
: DataType: BSL
Relation: Individual: probeTrigger
: Range: Intervention
Attribute: Individual: probeStartedAt
: DataType: DateTime
Relation: Individual: renalEvidence
: Range: Observation
: Multiple: 1
Relation: Individual: renalWorstObservation
: Range: Observation
Attribute: Individual: renalScore
: DataType: Integer
Relation: Individual: akiCase
: Range: AKICase
Attribute: Individual: akiBeforeProbe
: DataType: Boolean

# ---------- триггер ----------
Intervention: Model: Model ProbeTrigger
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: startedAt
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.availableAt)
: Attribute: probeLabel
:: Condition: IsDefined($$.startedAt)
:: SetValue: Concat("RP ", @.patient.$Value)
: Attribute: openProbe
:: Condition: IsDefined($$.probeLabel) && Count($($Base == "RenalProbeCase", $Value == $.probeLabel)) == 0
:: Attribute: error
:: SetValue:
    RenalProbeCase: Individual: $.probeLabel
    : Model: Model RenalProbe
    : patient: @.patient.$Value

# ---------- случай второй модели ----------
RenalProbeCase: Model: Model RenalProbe
: Permission: dataFeed
: Relation: patient
:: Immutable: 1
: Relation: probeTrigger
:: SetValue: MinBy($($Model == "Model ProbeTrigger", patient == $.patient), $It.startedAt)
: Attribute: probeStartedAt
:: SetValue: @.probeTrigger.startedAt
# те же наблюдения креатинина, что в creatinineEvidence случая ОПП
: Relation: renalEvidence
:: SetValue: $($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.probeStartedAt)
: Relation: renalWorstObservation
:: SetValue: MaxBy($($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt >= $.probeStartedAt), $It.value)
# почечный компонент SOFA по креатинину, мг/дл: < 1,2 → 0; 1,2–1,9 → 1; 2,0–3,4 → 2; 3,5–4,9 → 3; ≥ 5,0 → 4
: Attribute: renalScore
:: SetValue: IsUndefined(@.renalWorstObservation.value) ? undefined : @.renalWorstObservation.value >= 5.0 ? 4 : @.renalWorstObservation.value >= 3.5 ? 3 : @.renalWorstObservation.value >= 2.0 ? 2 : @.renalWorstObservation.value >= 1.2 ? 1 : 0
# чтение вывода другой модели: первый случай ОПП пациента и начался ли он до триггера
: Relation: akiCase
:: SetValue: MinBy($($Base == "AKICase", patient == $.patient), $It.onsetAt)
: Attribute: akiBeforeProbe
:: SetValue: IsDefined(@.akiCase.onsetAt) && @.akiCase.onsetAt <= $$.probeStartedAt
