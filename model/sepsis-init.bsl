# Sepsis model v1 parameters (model/sepsis.bsl). Durations — in seconds.
Settings: Individual: Sepsis Settings
: Model: Model Sepsis Settings
: cultureBeforeWindow: 259200
: cultureAfterWindow: 86400
: sofaBefore: 172800
: sofaAfter: 86400
: fio2Lookback: 14400
: baselineLookback: 2592000
: sepsisDelta: 2
: mapThreshold: 70
# M3: scale of the composite key “value, then earlier time” in MinBy / MaxBy; much larger than the window length in seconds
: tieScale: 1000000000000

# Rule sources (M4): the rules the demonstration shows (document 19). The model's own rules
# (K7, S2, S5, S6) have no source in the guidelines: since Ph6 they have a RuleSource with guideline “Model rule” and the assumption number.
# For the explanation choice (Ph10) the source is only the baseline-score principle; the order-in-time rule is the model's (S6).
RuleSource: Individual: R-suspicionAt
: Model: Model RuleSource
: ruleRef: Model Antibiotic / suspicionAt
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, suspected infection
: rationale: Suspicion — an antibiotic and culture pair (culture up to 72 h before the antibiotic or up to 24 h after); suspicion time — the earlier of the two
: ruleVersion: 1

RuleSource: Individual: R-sofaWindowStart
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaWindowStart
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, SOFA assessment window
: rationale: SOFA window — from 48 h before to 24 h after the suspicion time
: ruleVersion: 1

RuleSource: Individual: R-sofaRenal
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaRenal
: guideline: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, Table 1
: section: SOFA, renal
: rationale: Worst score in the window by creatinine or daily urine output
: ruleVersion: 1

RuleSource: Individual: R-sofaDelta
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaDelta
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, acute SOFA increase
: rationale: Increase — worst component score in the window minus baseline; baseline zero if organ dysfunction before suspicion is unknown
: ruleVersion: 1

RuleSource: Individual: R-sepsisStatus
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sepsisStatus
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions
: rationale: Sepsis — suspected infection and a SOFA increase of at least 2. “Not assessable” is a model decision (S2), not from the definition
: ruleVersion: 1

RuleSource: Individual: R-sepsisOnsetAt
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sepsisOnsetAt
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, infection onset
: rationale: Onset — the time of the earliest suspicion that meets the Sepsis-3 criterion
: ruleVersion: 1

RuleSource: Individual: R-onsetSuspicion
: Model: Model RuleSource
: ruleRef: Model SepsisCase / onsetSuspicion
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, infection onset
: rationale: Onset grounds — the earliest suspicion that meets the criterion
: ruleVersion: 1

RuleSource: Individual: R-renalAttribution
: Model: Model RuleSource
: ruleRef: Model SepsisCase / renalAttribution
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, baseline SOFA
: rationale: The baseline score is zero only if organ dysfunction before infection is unknown. AKI ongoing at the SOFA window start is known renal dysfunction, and it explains the renal increase in the window. The order-in-time rule is a model assumption (S6)
: ruleVersion: 1

# Sources of the displayed inferences (Ph6, document 17): Sepsis-3 where the rule comes from the definition; “Model rule” — the model's own
# rule with the assumption number and document. Not accepted by the expert.

RuleSource: Individual: R-cultureBefore
: Model: Model RuleSource
: ruleRef: Model Antibiotic / cultureBefore
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, suspected infection
: rationale: Culture before the antibiotic: no earlier than 72 h before; the earliest
: ruleVersion: 1

RuleSource: Individual: R-cultureAfter
: Model: Model RuleSource
: ruleRef: Model Antibiotic / cultureAfter
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, suspected infection
: rationale: Culture after the antibiotic: no later than 24 h after
: ruleVersion: 1

RuleSource: Individual: R-sofaWindowEnd
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaWindowEnd
: guideline: Seymour et al., JAMA 2016;315(8):762–774
: section: Methods, SOFA assessment window
: rationale: SOFA window — up to 24 h after the suspicion time
: ruleVersion: 1

RuleSource: Individual: R-worstCreatinine
: Model: Model RuleSource
: ruleRef: Model Antibiotic / worstCreatinine
: guideline: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, Table 1
: section: SOFA, renal; window — Seymour 2016
: rationale: Worst creatinine in the SOFA window; on ties — the earlier observation (M3)
: ruleVersion: 1

RuleSource: Individual: R-worstUrine
: Model: Model RuleSource
: ruleRef: Model Antibiotic / worstUrine
: guideline: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, Table 1
: section: SOFA, renal; window — Seymour 2016
: rationale: Worst daily urine output in the SOFA window (mL/day from uo24h of the AKI model and weight)
: ruleVersion: 1

RuleSource: Individual: R-sofaCoag
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaCoag
: guideline: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, Table 1
: section: SOFA, coagulation
: rationale: Score by the worst platelet count in the window
: ruleVersion: 1

RuleSource: Individual: R-sofaCardio
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaCardio
: guideline: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, Table 1
: section: SOFA, cardiovascular
: rationale: Score by vasopressors, otherwise by MAP below 70 mmHg
: ruleVersion: 1

RuleSource: Individual: R-sofaCns
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaCns
: guideline: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, Table 1
: section: SOFA, CNS
: rationale: Score by the worst GCS sum in the window; intubated — not assessable (S3, model rule)
: ruleVersion: 1

RuleSource: Individual: R-baseCoag
: Model: Model RuleSource
: ruleRef: Model Antibiotic / baseCoag
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, baseline SOFA; S1 — model rule
: rationale: Baseline score — the best over 30 days before the window; no data — the “baseline zero” assumption, flagged
: ruleVersion: 1

RuleSource: Individual: R-baseLiver
: Model: Model RuleSource
: ruleRef: Model Antibiotic / baseLiver
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, baseline SOFA; S1 — model rule
: rationale: Baseline score — the best over 30 days before the window; no data — the “baseline zero” assumption, flagged
: ruleVersion: 1

RuleSource: Individual: R-baseRenal
: Model: Model RuleSource
: ruleRef: Model Antibiotic / baseRenal
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, baseline SOFA; S1 — model rule
: rationale: Baseline score — the best over 30 days before the window; no data — the “baseline zero” assumption, flagged
: ruleVersion: 1

RuleSource: Individual: R-renalDelta
: Model: Model RuleSource
: ruleRef: Model Antibiotic / renalDelta
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, acute SOFA increase; S4 — model rule
: rationale: Renal component increase — worst in the window minus baseline, not less than 0
: ruleVersion: 1

RuleSource: Individual: R-sofaUnknown
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sofaUnknown
: guideline: Model rule
: section: S2 (document 14, K6)
: rationale: Components with no data in the window are “not assessable”; “no” is not inferred while a component is not assessable
: ruleVersion: 1

RuleSource: Individual: R-sepsisLabel
: Model: Model RuleSource
: ruleRef: Model Antibiotic / sepsisLabel
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions; case birth — model rule (M6, document 16)
: rationale: The first antibiotic with status met gives birth to the patient's sepsis case
: ruleVersion: 1

RuleSource: Individual: R-openSepsis
: Model: Model RuleSource
: ruleRef: Model Antibiotic / openSepsis
: guideline: Model rule
: section: M6 (document 16)
: rationale: Sepsis case birth batch from the initiator by sepsisLabel
: ruleVersion: 1

RuleSource: Individual: R-sepsisRecognizedAt
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sepsisOnsetAt.sepsisRecognizedAt
: guideline: Model rule
: section: Separation of timescales (document 01; K5, document 15)
: rationale: Recognition moment — the clock at the moment the onset is inferred; not revised
: ruleVersion: 1

RuleSource: Individual: R-sepsisRecognitionDelay
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sepsisOnsetAt.sepsisRecognitionDelay
: guideline: Model rule
: section: Separation of timescales (document 01; K5, document 15)
: rationale: Recognition delay — from clinical onset to the recognition moment
: ruleVersion: 1

RuleSource: Individual: R-renalBySepsis
: Model: Model RuleSource
: ruleRef: Model SepsisCase / renalBySepsis
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions: organ dysfunction due to infection; hypothesis — model rule (Ph10)
: rationale: First hypothesis: the renal increase is part of sepsis organ dysfunction; grounds — the onset suspicion
: ruleVersion: 1

RuleSource: Individual: R-renalAlternative
: Model: Model RuleSource
: ruleRef: Model SepsisCase / renalAlternative
: guideline: Model rule
: section: S5 (document 14, K7; v1.3 — document 16, Sec. 6b)
: rationale: Second hypothesis: AKI that began before the SOFA window and had not ended by its start
: ruleVersion: 1

RuleSource: Individual: R-renalAlternativeEnded
: Model: Model RuleSource
: ruleRef: Model SepsisCase / renalAlternativeEnded
: guideline: Model rule
: section: S6 (document 16, Sec. 6b)
: rationale: AKI that began before the window and ended by its start — a rejected explanation
: ruleVersion: 1

RuleSource: Individual: R-sofaDeltaWithoutRenal
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sofaDeltaWithoutRenal
: guideline: Model rule
: section: S5 (document 14, K7)
: rationale: SOFA increase without the renal component
: ruleVersion: 1

RuleSource: Individual: R-sepsisWithoutRenal
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sepsisWithoutRenal
: guideline: Model rule
: section: S5 (document 14, K7)
: rationale: Sepsis-3 criterion without the renal increase under the second hypothesis
: ruleVersion: 1

RuleSource: Individual: R-sofaDeltaAttributed
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sofaDeltaAttributed
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions, acute SOFA increase; S6 — model rule
: rationale: Increase under the chosen explanation: with “aki” the renal increase is not counted
: ruleVersion: 1

RuleSource: Individual: R-sepsisUnderAttribution
: Model: Model RuleSource
: ruleRef: Model SepsisCase / sepsisUnderAttribution
: guideline: Singer et al., JAMA 2016;315(8):801–810
: section: Sepsis-3 definitions: SOFA increase of at least 2; S6 — model rule
: rationale: Sepsis-3 criterion under the chosen explanation of the renal increase
: ruleVersion: 1
