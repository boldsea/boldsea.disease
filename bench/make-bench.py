#!/usr/bin/env python3
"""Short sets for performance measurements (a run takes minutes, not an hour).

    python3 -I bench/make-bench.py

Takes fixed admissions from ready streams and writes to bench/data/:
    mimic-s.jsonl     12 MIMIC demo v2 admissions of different profiles (see MIMIC_S)
    mimic-long.jsonl  heavy profile: long ICU stay with hourly urine output, cut CUT_DAYS days after urine output starts
    train-s.jsonl     8 synthetic admissions from the training set (train only: tune and test are not used for measurements)

The composition is fixed so that measurements of different versions are comparable. The sets are for speed, not for accuracy.
"""
import json
import os
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
OUT = os.path.join(HERE, 'data')

# profile → admission (chosen from the v2 stream run of 6 November 2026, out/mimic-demo-v2s.log)
MIMIC_S = {
    'M22942076': 'стадия 3 по диурезу, 1,7 сут',
    'M28506150': 'диурез, история 9 креатининов',
    'M24745425': 'два эпизода (N1 разрешён, N2)',
    'M24294180': 'короткий ОРИТ, эпизод разрешён',
    'M27617929': 'диурез 113 ч, стадия 3',
    'M24181354': 'ЗПТ, стадия 3, 9 сут',
    'M20457729': 'длинная амбулаторная история (11), 1,2 сут, без ОРИТ',
    'M29176490': 'история 9, 0,8 сут, без ОРИТ',
    'M24698912': 'пометка ESRD, 16 сут, нефротоксичные 18',
    'M22413744': 'без ОРИТ, 15,8 сут, 18 креатининов',
    'M20297618': 'эпизод разрешён, нефротоксичные',
    'M25085565': '14 сут, 16 креатининов, редкий диурез',
}
MIMIC_LONG = {'M23559586': 'ОРИТ 444 ч диуреза, ЗПТ нет, история 65 креатининов'}
CUT_DAYS = 7
TRAIN_S = ['P0229', 'P0202', 'P0141', 'P0246', 'P0091', 'P0016', 'P0022', 'P0154']


def read(path, keep):
    out = []
    with open(path) as f:
        for line in f:
            r = json.loads(line)
            if r['patient'] in keep:
                out.append(r)
    return out


def ts(s):
    return datetime.strptime(s[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=timezone.utc)


def iso(d):
    return d.strftime('%Y-%m-%dT%H:%M:%S.000Z')


def cut(recs, days):
    """Cut an admission: records available no later than urine output start (else admission) + days; discharge is moved there too."""
    start = {r['patient']: ts(r['admittedAt']) for r in recs if r['model'] == 'Model Patient'}
    for r in recs:
        if r['model'] == 'Model UrineOutput':
            p = r['patient']
            start[p] = min(start.get('uo:' + p, ts(r['observedAt'])), ts(r['observedAt']))
            start['uo:' + p] = start[p]
    out = []
    for r in recs:
        end = start[r['patient']] + timedelta(days=days)
        if r['model'] == 'Model Patient':
            r = dict(r)
            r['dischargedAt'] = iso(min(ts(r['dischargedAt']), end))
        elif ts(r['availableAt']) > end:
            continue
        out.append(r)
    return out


def write(name, recs, order):
    os.makedirs(OUT, exist_ok=True)
    rank = {p: i for i, p in enumerate(order)}
    recs = sorted(recs, key=lambda r: rank[r['patient']])     # stable: order within a patient is kept
    with open(os.path.join(OUT, name), 'w') as f:
        for r in recs:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
    got = sorted({r['patient'] for r in recs}, key=rank.get)
    missing = [p for p in order if p not in got]
    print(f'{name}: {len(got)} пациентов, {len(recs)} записей' + (f'; нет: {missing}' if missing else ''))


def main():
    mimic = os.path.join(PROJECT, 'data/mimic-iv-demo/stream/stream.jsonl')
    train = os.path.join(PROJECT, 'generator/out/stream_train.jsonl')
    write('mimic-s.jsonl', read(mimic, MIMIC_S), list(MIMIC_S))
    write('mimic-long.jsonl', cut(read(mimic, MIMIC_LONG), CUT_DAYS), list(MIMIC_LONG))
    write('train-s.jsonl', read(train, set(TRAIN_S)), TRAIN_S)


if __name__ == '__main__':
    main()
