#!/usr/bin/env python3
"""Experiment "freezing creatinine windows" (6 November 2026; adopted in model v2.2 with horizon 259200 s, so it no longer
applies to the current model/ — run it on model v2.1: bench/models/aki-course-v2.1.bsl). From bench/models/*-v2.1 builds bench/models/aki-course-scrfreeze.bsl and aki-init-scrfreeze.bsl.

    python3 -I bench/make-scrfreeze.py [horizon, s]     (default 172800 = 48 h)

A one-time fact scrFrozen on a creatinine — modelled on uoFrozen: set when the clock has passed more than
scrRecalcHorizon since availability. After that the four window queries (n48h, n7d, priorMinObservation,
baselineObservation) are no longer recomputed. A late result revises inferences only for those
creatinines that are not frozen yet.
"""
import io
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
horizon = sys.argv[1] if len(sys.argv) > 1 else '172800'


def rep(t, o, n, count=1):
    assert t.count(o) == count, (o[:70], t.count(o))
    return t.replace(o, n)


t = io.open(os.path.join(HERE, 'models/aki-course-v2.1.bsl'), encoding='utf-8').read()
t = rep(t, 'Attribute: Individual: uoFrozen\n: DataType: Boolean\n',
        'Attribute: Individual: uoFrozen\n: DataType: Boolean\nAttribute: Individual: scrFrozen\n: DataType: Boolean\n'
        'Attribute: Individual: scrRecalcHorizon\n: DataType: Duration\n')
t = rep(t, ': Attribute: recalcHorizon\n:: Permission: clinicalExpert\n',
        ': Attribute: recalcHorizon\n:: Permission: clinicalExpert\n: Attribute: scrRecalcHorizon\n:: Permission: clinicalExpert\n')
t = rep(t, '# KDIGO: прирост ≥ 0,3 мг/дл за 48 ч; основание — конкретное наблюдение (⚠1)\n',
        '# Окна креатинина пересчитываются только в пределах scrRecalcHorizon от доступности, затем замораживаются\n'
        '# однократным фактом scrFrozen (как uoFrozen): иначе каждое событие пациента и каждый тик пересчитывают окна\n'
        '# всех прежних креатининов, включая историю до поступления (bench/README.md, профиль).\n'
        ': Attribute: scrFrozen\n'
        ':: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)\n'
        ':: SetValue: DateDiff(@("Sim Clock").now, $$.availableAt) > @("AKI Settings").scrRecalcHorizon ? true : undefined\n'
        ':: Immutable: 1\n'
        '# KDIGO: прирост ≥ 0,3 мг/дл за 48 ч; основание — конкретное наблюдение (⚠1)\n')
for prop in ('n48h', 'n7d'):
    t = rep(t, f': Attribute: {prop}\n:: Condition: IsDefined($$.value)\n',
            f': Attribute: {prop}\n:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)\n')
for prop in ('priorMinObservation', 'baselineObservation'):
    t = rep(t, f': Relation: {prop}\n:: Condition: IsDefined($$.value)\n',
            f': Relation: {prop}\n:: Condition: IsDefined($$.value) && IsUndefined($$.scrFrozen)\n')
io.open(os.path.join(HERE, 'models/aki-course-scrfreeze.bsl'), 'w', encoding='utf-8').write(t)

i = io.open(os.path.join(HERE, 'models/aki-init-v2.1.bsl'), encoding='utf-8').read()
i = rep(i, ': recalcHorizon: 7200\n', f': recalcHorizon: 7200\n: scrRecalcHorizon: {horizon}\n')
io.open(os.path.join(HERE, 'models/aki-init-scrfreeze.bsl'), 'w', encoding='utf-8').write(i)
print('scrRecalcHorizon =', horizon)
