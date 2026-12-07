# =====================================================================
# Sepsis records (document 14, R1): the record layer for the sepsis model — only what the feed writes.
# Loaded next to the AKI model: replay.cjs --with model/sepsis-records.bsl. The AKI model does not read these records.
# Stream — adapter/mimic_demo.py --scope all (version 3); fields and rules — adapter/README.md.
# No inferences here: the sepsis model (R3) adds them in its own file on top of this layer.
# Properties shared with AKI (patient, observedAt, availableAt, startedAt, endedAt, sourceRef, drug, value) are declared in aki-course.bsl.
# =====================================================================

# ---------- record properties ----------
Attribute: Individual: specimen
: DataType: String
Attribute: Individual: route
: DataType: String
Attribute: Individual: unit
: DataType: String
Attribute: Individual: flag
: DataType: String
Attribute: Individual: result
: DataType: EnumType
: AttributeValue: positive
: AttributeValue: negative
Attribute: Individual: organism
: DataType: String
Attribute: Individual: resultAt
: DataType: DateTime


# culture: collection, then result — an update with the same id
Observation: Model: Model Culture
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
: Attribute: specimen
:: Permission: dataFeed
: Attribute: flag
:: Permission: dataFeed
: Attribute: result
:: Permission: dataFeed
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)   # value role: result — an update after collection
: Attribute: organism
:: Permission: dataFeed
: Attribute: resultAt
:: Permission: dataFeed
:: ValueCondition: $Input >= $$.observedAt

# platelets, ×10^3/µL
Observation: Model: Model Platelets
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
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# total bilirubin, mg/dL
Observation: Model: Model Bilirubin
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
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# arterial blood PaO2, mmHg
Observation: Model: Model PaO2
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
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# FiO2, fraction (blood gases — with specimen, bedside — without)
Observation: Model: Model FiO2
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
: Attribute: specimen
:: Permission: dataFeed
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# mean arterial pressure, mmHg; flag: invasive / noninvasive
Observation: Model: Model MAP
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
: Attribute: flag
:: Permission: dataFeed
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# GCS, eyes
Observation: Model: Model GCS Eye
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
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# GCS, verbal; flag unable — intubated, not assessable
Observation: Model: Model GCS Verbal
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
: Attribute: flag
:: Permission: dataFeed
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# GCS, motor
Observation: Model: Model GCS Motor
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
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.observedAt) && IsDefined($$.availableAt)

# antibiotic order (prescriptions)
Intervention: Model: Model Antibiotic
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
: Attribute: route
:: Permission: dataFeed
: Attribute: startedAt
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.availableAt)
: Attribute: endedAt
:: Permission: dataFeed
:: Condition: IsDefined($$.startedAt)

# constant-rate vasopressor infusion segment; value — rate in unit
Intervention: Model: Model Vasopressor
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
: Attribute: unit
:: Permission: dataFeed
: Attribute: startedAt
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.availableAt)
: Attribute: endedAt
:: Permission: dataFeed
:: Condition: IsDefined($$.startedAt)
: Attribute: value
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.startedAt)

# mechanical ventilation; flag: invasive / noninvasive
Intervention: Model: Model Ventilation
: Permission: dataFeed
: Relation: patient
:: Permission: dataFeed
:: Immutable: 1
: Attribute: availableAt
:: Permission: dataFeed
:: Immutable: 1
: Attribute: sourceRef
:: Permission: dataFeed
: Attribute: flag
:: Permission: dataFeed
: Attribute: startedAt
:: Permission: dataFeed
:: Immutable: 1
:: Condition: IsDefined($$.availableAt)
: Attribute: endedAt
:: Permission: dataFeed
:: Condition: IsDefined($$.startedAt)

# ICU stay — the mimic-code sofa / sepsis3 unit
Intervention: Model: Model ICUStay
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
