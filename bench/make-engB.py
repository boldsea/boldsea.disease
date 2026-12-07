#!/usr/bin/env python3
"""Experiment "model simplification after engine packages A and B" (document 10): from bench/models/aki-course-v2.2.bsl builds
bench/models/aki-course-engB.bsl (adopted as model v2.3). Initial values do not change.

    python3 -I bench/make-engB.py

1. Grounds relations via MinBy / MaxBy instead of First / Last(OrderBy(...)) — 8 places.
2. Union(a, b, c) instead of Union(Union(a, b), c) in stageObservedAt.
3. onsetAt: IsUndefined(@.onsetIntervention.startedAt) instead of a relation check (Pp7).
4. Outpatient baseline — Median instead of Avg (expert decision Ss6).
"""
import io
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def rep(t, o, n):
    assert t.count(o) == 1, (o[:80], t.count(o))
    return t.replace(o, n)


t = io.open(os.path.join(HERE, 'models/aki-course-v2.2.bsl'), encoding='utf-8').read()
W48 = '$($Model == "Model Creatinine", patient == $.patient, IsDefined($$It.value) == true, observedAt < $.observedAt, DateDiff($.observedAt, $It.observedAt) <= @("AKI Settings").window48h)'
W7 = W48.replace('window48h', 'window7d')
t = rep(t, f'First(OrderBy({W48}, $It.value))', f'MinBy({W48}, $It.value)')
t = rep(t, f'First(OrderBy({W7}, $It.value))', f'MinBy({W7}, $It.value)')
WB = '$($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true, observedAt <= $.observedAt)'
WA = '$($Model == "Model Weight", patient == $.patient, IsDefined($$It.value) == true)'
t = rep(t, f'Coalesce(Last(OrderBy({WB}, $It.observedAt)), First(OrderBy({WA}, $It.observedAt)))',
        f'Coalesce(MaxBy({WB}, $It.observedAt), MinBy({WA}, $It.observedAt))')
ON = 'Union($($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, stageScr >= 1), $($Model == "Model UrineOutput", patient == $.patient, observedAt > $.lowerLimit, stageUo >= 1))'
t = rep(t, f'First(OrderBy({ON}, $It.observedAt))', f'MinBy({ON}, $It.observedAt)')
RR = '$($Model == "Model RRT", patient == $.patient, startedAt > $.lowerLimit)'
t = rep(t, f'First(OrderBy({RR}, $It.startedAt))', f'MinBy({RR}, $It.startedAt)')
BO = '$($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, observedAt < $.onsetAt, stageScr == 0)'
t = rep(t, f'Last(OrderBy({BO}, $It.observedAt))', f'MaxBy({BO}, $It.observedAt)')
CB = '$($Model == "Model Creatinine", patient == $.patient, observedAt > $.lowerLimit, stageScr >= 1)'
t = rep(t, f'First(OrderBy({CB}, $It.observedAt))', f'MinBy({CB}, $It.observedAt)')
t = rep(t, 'Union(Union(Map(Filter(@.creatinineEvidence, $$It.stageScr >= $.stage), $It.observedAt), Map(Filter(@.uoEvidence, $$It.stageUo >= $.stage), $It.observedAt)), $.stage == 3',
        'Union(Map(Filter(@.creatinineEvidence, $$It.stageScr >= $.stage), $It.observedAt), Map(Filter(@.uoEvidence, $$It.stageUo >= $.stage), $It.observedAt), $.stage == 3')
t = rep(t, '(IsUndefined($$.onsetIntervention) || ', '(IsUndefined(@.onsetIntervention.startedAt) || ')
t = rep(t, ':: SetValue: Avg($($Model == "Model Creatinine", patient == $CurrentIndividual, setting == "outpatient"',
        ':: SetValue: Median($($Model == "Model Creatinine", patient == $CurrentIndividual, setting == "outpatient"')
io.open(os.path.join(HERE, 'models/aki-course-engB.bsl'), 'w', encoding='utf-8').write(t)
print('ok')
