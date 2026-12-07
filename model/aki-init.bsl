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
: tolerance: 0.000000001
: scrTieScale: 1000000000000
: mdrdEgfr: 75
: mdrdK: 175
: mdrdScrExp: -1.154
: mdrdAgeExp: -0.203
: mdrdFemale: 0.742
: ckdCode10: N18
: ckdCode9: 585

Clock: Individual: Sim Clock
: Model: Model Clock

RuleSource: Individual: R-stageScr
: Model: Model RuleSource
: ruleRef: Model Creatinine / stageScr
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2, Table 2
: rationale: Stage by ratio to baseline, or by the absolute threshold of 4.0 mg/dL with an acute rise
: ruleVersion: 1

# Sources of displayed inferences (Ph6, document 17): KDIGO where the rule comes from the guideline; "Model rule" is the model's own
# rule, with the decision or assumption number and document. RuleSource is data and does not change inferences. Not accepted by an expert.

RuleSource: Individual: R-baselineImputed
: Model: Model RuleSource
: ruleRef: Model Patient / baselineImputed
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2 (rationale for 2.1.1)
: rationale: Without a measured baseline, MDRD back-calculation at eGFR 75 mL/min/1.73 m², only with no signs of CKD (decision Ss6, document 07)
: ruleVersion: 1

RuleSource: Individual: R-ratio
: Model: Model RuleSource
: ruleRef: Model Creatinine / ratio
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.1
: rationale: Ratio to baseline: the AKI criterion is a rise to 1.5 times baseline or more within 7 days
: ruleVersion: 1

RuleSource: Individual: R-absRiseMet
: Model: Model RuleSource
: ruleRef: Model Creatinine / absRiseMet
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.1
: rationale: Creatinine rise of 0.3 mg/dL or more within 48 h
: ruleVersion: 1

RuleSource: Individual: R-onRrt
: Model: Model RuleSource
: ruleRef: Model Creatinine / onRrt
: guideline: Model rule
: section: Expert decision Ss7.2, document 07 (M5, document 16)
: rationale: Creatinine drawn during RRT is not counted for episode end
: ruleVersion: 1

RuleSource: Individual: R-caseLabelScr
: Model: Model RuleSource
: ruleRef: Model Creatinine / caseLabel
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.1; case birth is model rule D5 (document 02)
: rationale: A positive creatinine (stage 1 or higher) after admission gives birth to a case if none is open and the previous case's hold window has passed
: ruleVersion: 1

RuleSource: Individual: R-openCaseScr
: Model: Model RuleSource
: ruleRef: Model Creatinine / openCase
: guideline: Model rule
: section: D5 (document 02)
: rationale: AKI case birth batch from the initiator, by the caseLabel mark
: ruleVersion: 1

RuleSource: Individual: R-caseLabelUo
: Model: Model RuleSource
: ruleRef: Model UrineOutput / caseLabel
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.1; birth by oliguria is model rule D8 (document 02)
: rationale: A urine output hour at stage 1 or higher after admission gives birth to a case if none is open and the previous case's hold window has passed
: ruleVersion: 1

RuleSource: Individual: R-openCaseUo
: Model: Model RuleSource
: ruleRef: Model UrineOutput / openCase
: guideline: Model rule
: section: D5, D8 (document 02)
: rationale: AKI case birth batch from the initiator, by the caseLabel mark
: ruleVersion: 1

RuleSource: Individual: R-weightKg
: Model: Model RuleSource
: ruleRef: Model UrineOutput / weightKg
: guideline: Model rule
: section: D9 (document 02); KDIGO 2012, Table 2: urine output criteria in mL/kg/h
: rationale: Weight at the time of observation; if there is no earlier weighing, the first known one. A late weight revises the hour (v2.10)
: ruleVersion: 1

RuleSource: Individual: R-uo24h
: Model: Model RuleSource
: ruleRef: Model UrineOutput / uo24h
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2, Table 2
: rationale: Urine output over 24 h in mL/kg/h, for stage 3 (below 0.3 mL/kg/h over 24 h). Averaging only over a filled window is a model rule
: ruleVersion: 1

RuleSource: Individual: R-stageUo
: Model: Model RuleSource
: ruleRef: Model UrineOutput / stageUo
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2, Table 2
: rationale: Stage by urine output: below 0.5 mL/kg/h for 6 h is 1, for 12 h is 2; below 0.3 mL/kg/h for 24 h or anuria for 12 h is 3
: ruleVersion: 1

RuleSource: Individual: R-onsetAt
: Model: Model RuleSource
: ruleRef: Model AKICase / onsetAt
: guideline: Model rule
: section: D8 (document 02); KDIGO does not define the onset time
: rationale: Onset is the first positive observation (creatinine or urine output) or the start of RRT after the episode boundary
: ruleVersion: 1

RuleSource: Individual: R-onsetObservation
: Model: Model RuleSource
: ruleRef: Model AKICase / onsetObservation
: guideline: Model rule
: section: D8 (document 02)
: rationale: Grounds of onset: the earlier of the first positive creatinine and urine output observations; at equal times, creatinine
: ruleVersion: 1

RuleSource: Individual: R-onsetScrObservation
: Model: Model RuleSource
: ruleRef: Model AKICase / onsetScrObservation
: guideline: Model rule
: section: D8, v2.5 (document 02)
: rationale: The first positive creatinine after the episode boundary
: ruleVersion: 1

RuleSource: Individual: R-caseBaseline
: Model: Model RuleSource
: ruleRef: Model AKICase / caseBaseline
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.1; choice of grounds is a model rule (M1, M9, document 16)
: rationale: The episode baseline is the one at the episode's first positive creatinine; episode end is measured against it (Ss7.2)
: ruleVersion: 1

RuleSource: Individual: R-recoveryFrom
: Model: Model RuleSource
: ruleRef: Model AKICase / recoveryFrom
: guideline: Model rule
: section: Expert decision Ss7.2, document 07; ADQI 16 reversal principle (Chawla et al., Nat Rev Nephrol 2017;13:241–257)
: rationale: Start of a run without deviation: creatinine does not meet stage 1 criteria against the episode baseline; for an oliguria episode, normal urine output
: ruleVersion: 1

RuleSource: Individual: R-resolvedAt
: Model: Model RuleSource
: ruleRef: Model AKICase / resolvedAt
: guideline: Model rule
: section: Expert decision Ss7.2, document 07; ADQI 16 reversal principle (Chawla et al., Nat Rev Nephrol 2017;13:241–257)
: rationale: Episode end: a run without deviation held for 48 h, without RRT; a deviation in the hold window that becomes known later revokes the end (M9)
: ruleVersion: 1
