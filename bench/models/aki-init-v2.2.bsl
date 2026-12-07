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
: resolutionFactor: 1.25
: resolutionHold: 172800
: baselinePolicy: min7d
: recalcHorizon: 7200
: scrRecalcHorizon: 259200
: tolerance: 0.000000001

Clock: Individual: Sim Clock
: Model: Model Clock

RuleSource: Individual: R-stageScr
: Model: Model RuleSource
: ruleRef: Model Creatinine / stageScr
: guideline: KDIGO Clinical Practice Guideline for AKI, 2012
: section: 2.1.2, табл. 2
: rationale: Стадия по кратности к исходному уровню, абсолютному порогу 4,0 мг/дл при остром приросте
: ruleVersion: 1
