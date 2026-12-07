# =====================================================================
# SA-AKI (sepsis-associated AKI), model v1.1 (document 17, Ph9; v1.1: saAkiStatus without Condition freeze, document 22, T15). BSL Kernel v6.1, eventflow-core 639b7cf0.
# Definition: ADQI 2023 (Zarbock et al., Nat Rev Nephrol 2023;19:401–417): SA-AKI meets Sepsis-3 and KDIGO criteria
# at once, with AKI within 7 days of the sepsis diagnosis; early within the first 48 h, late from 48 h to 7 days.
# mimic-code and reference implementation code was not read while writing (knowledge firewall).
#
# A model over inferences of other models: it reads only the inferences of the first two, the sepsis case (sepsisOnsetAt) and AKI cases
# (onsetAt, resolvedAt, stage), not records. A revision of any of them arrives here as a revision of SA-AKI with grounds.
# Loaded as the fourth package after AKI and sepsis:
#   replay.cjs --with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl \
#              --with model/sa-aki.bsl --with model/sa-aki-init.bsl
# Properties extend the sepsis case model (as sepsis extends the record models); inferences of the first two models do not change.
#
# Node table: node, actor, what it is fixed on, condition facts
#   saAkiCase … saAkiStage      engine   sepsis case      sepsisOnsetAt defined
#   saAkiStatus                 engine   sepsis case      sepsisOnsetAt defined; clock
#   akiBeforeSepsis             engine   sepsis case      sepsisOnsetAt defined
#
# Model assumptions (not clinical rules):
#   [A1] sepsis diagnosis is sepsisOnsetAt of the sepsis model (time of suspicion), not the moment of recognition;
#   [A2] SA-AKI is AKI with onset no earlier than sepsis onset (saAkiBefore = 0); AKI that began earlier and continues
#        is not SA-AKI and is shown separately (akiBeforeSepsis; a competing explanation, Ph10);
#   [A3] "no" only after the clock has passed the 7-day window; before that, "window open". "No" is revised
#        if AKI with onset in the window becomes known later (late result).
# =====================================================================

# ---------- Properties ----------
Attribute: Individual: saAkiWindow
: DataType: Duration
Attribute: Individual: saAkiEarly
: DataType: Duration
Attribute: Individual: saAkiBefore
: DataType: Duration

Relation: Individual: saAkiCase
: Range: AKICase
Attribute: Individual: saAkiOnsetAt
: DataType: DateTime
Attribute: Individual: saAkiRecognizedAt
: DataType: DateTime
Attribute: Individual: saAkiRecognitionDelay
: DataType: Duration
Attribute: Individual: saAkiTiming
: DataType: EnumType
: AttributeValue: early
: AttributeValue: late
Attribute: Individual: saAkiStage
: DataType: Integer
Attribute: Individual: saAkiStatus
: DataType: EnumType
: AttributeValue: met
: AttributeValue: notMet
: AttributeValue: open
Relation: Individual: akiBeforeSepsis
: Range: AKICase

# ---------- Parameters ----------
Settings: Model: Model SA-AKI Settings
: Permission: clinicalExpert
: Condition: Count($($Model == "Model SA-AKI Settings")) == 0
: Attribute: saAkiWindow
:: Permission: clinicalExpert
: Attribute: saAkiEarly
:: Permission: clinicalExpert
: Attribute: saAkiBefore
:: Permission: clinicalExpert

# ---------- SA-AKI on the sepsis case ----------
SepsisCase: Model: Model SepsisCase
# first AKI with onset in [sepsis onset − saAkiBefore, sepsis onset + saAkiWindow]; at equal onset, by mark [A2]
: Relation: saAkiCase
:: SetValue: MinBy(OrderBy($($Base == "AKICase", patient == $.patient, onsetAt >= DateAdd($.sepsisOnsetAt, -@("SA-AKI Settings").saAkiBefore), onsetAt <= DateAdd($.sepsisOnsetAt, @("SA-AKI Settings").saAkiWindow)), $It.$Value), $It.onsetAt)
: Attribute: saAkiOnsetAt
:: SetValue: @.saAkiCase.onsetAt
:: Attribute: saAkiRecognizedAt
::: SetValue: @("Sim Clock").now
::: Immutable: 1
:: Attribute: saAkiRecognitionDelay
::: SetValue: DateDiff($.saAkiOnsetAt.saAkiRecognizedAt, $.saAkiOnsetAt)
# ADQI 2023: early is AKI within the first 48 h of the sepsis diagnosis, late is from 48 h to 7 days
: Attribute: saAkiTiming
:: SetValue: DateDiff(@.saAkiCase.onsetAt, $.sepsisOnsetAt) <= @("SA-AKI Settings").saAkiEarly ? "early" : "late"
: Attribute: saAkiStage
:: SetValue: @.saAkiCase.stage
# [A3]: "no" only when the clock has passed the window; the grounds for "yes" is the saAkiCase relation
# T15 (v1.1): the condition is in SetValue (⊥ revokes), as in [O2]: in Condition the status froze when sepsis onset was revoked
: Attribute: saAkiStatus
:: SetValue: IsUndefined($$.sepsisOnsetAt) ? undefined : IsDefined($$.saAkiCase) ? "met" : DateDiff(@("Sim Clock").now, $.sepsisOnsetAt) > @("SA-AKI Settings").saAkiWindow ? "notMet" : "open"
# [A2]: AKI that began before sepsis and had not ended by its onset
: Relation: akiBeforeSepsis
:: SetValue: MinBy(OrderBy($($Base == "AKICase", patient == $.patient, onsetAt < DateAdd($.sepsisOnsetAt, -@("SA-AKI Settings").saAkiBefore), IsUndefined($$It.resolvedAt) == true || resolvedAt >= $.sepsisOnsetAt), $It.$Value), $It.onsetAt)
