# Parameters of the SA-AKI v1 model (model/sa-aki.bsl). Durations are in seconds.
Settings: Individual: SA-AKI Settings
: Model: Model SA-AKI Settings
: saAkiWindow: 604800
: saAkiEarly: 172800
: saAkiBefore: 0

# Rule sources (M4): not accepted by an expert.
RuleSource: Individual: R-saAkiCase
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiCase
: guideline: Zarbock et al., Nat Rev Nephrol 2023;19:401–417 (ADQI 28)
: section: SA-AKI definition
: rationale: SA-AKI meets Sepsis-3 and KDIGO criteria at once, with AKI within 7 days of the sepsis diagnosis. Onset no earlier than sepsis is a model assumption (A2)
: ruleVersion: 1

RuleSource: Individual: R-saAkiTiming
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiTiming
: guideline: Zarbock et al., Nat Rev Nephrol 2023;19:401–417 (ADQI 28)
: section: Timing phenotypes
: rationale: Early SA-AKI is within the first 48 h of the sepsis diagnosis, late is from 48 h to 7 days
: ruleVersion: 1

# Ph6: sources of the other displayed SA-AKI inferences.

RuleSource: Individual: R-saAkiOnsetAt
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiOnsetAt
: guideline: Zarbock et al., Nat Rev Nephrol 2023;19:401–417 (ADQI 28)
: section: SA-AKI definition
: rationale: SA-AKI onset is the onset of the AKI case it rests on
: ruleVersion: 1

RuleSource: Individual: R-saAkiRecognizedAt
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiOnsetAt.saAkiRecognizedAt
: guideline: Model rule
: section: Separation of timescales (document 01)
: rationale: Recognition time is the clock at the moment of inference; not revised
: ruleVersion: 1

RuleSource: Individual: R-saAkiRecognitionDelay
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiOnsetAt.saAkiRecognitionDelay
: guideline: Model rule
: section: Separation of timescales (document 01)
: rationale: Recognition delay runs from SA-AKI onset to the moment of recognition
: ruleVersion: 1

RuleSource: Individual: R-saAkiStage
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiStage
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2, Table 2
: rationale: SA-AKI stage is the stage of the AKI case it rests on
: ruleVersion: 1

RuleSource: Individual: R-saAkiStatus
: Model: Model RuleSource
: ruleRef: Model SepsisCase / saAkiStatus
: guideline: Zarbock et al., Nat Rev Nephrol 2023;19:401–417 (ADQI 28)
: section: SA-AKI definition; A3 is a model rule
: rationale: “Yes” if there is AKI in the 7-day window; “no” only when the clock has passed the window; before that, “window open”
: ruleVersion: 1

RuleSource: Individual: R-akiBeforeSepsis
: Model: Model RuleSource
: ruleRef: Model SepsisCase / akiBeforeSepsis
: guideline: Model rule
: section: A2 (document 16, Sec. 6a)
: rationale: AKI that began before sepsis and had not ended by its onset is not SA-AKI; shown separately
: ruleVersion: 1
