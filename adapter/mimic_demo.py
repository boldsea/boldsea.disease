#!/usr/bin/env python3
"""Adapter MIMIC-IV Clinical Database Demo 2.2 → canonical stream of the "AKI Course" PoC (T6).

Python 3.9+ standard library only. The unit is one admission (hadm_id), stream patient M<hadm_id>.

    python3 adapter/mimic_demo.py [--src data/mimic-iv-demo/mimic-iv-clinical-database-demo-2.2] [--out data/mimic-iv-demo/stream]
                                  [--scope aki|all]

--scope aki (default) — version 2 stream for the AKI model, byte-identical to the one before version 3.
--scope all — version 3: the same AKI records plus records for the sepsis model (document 14, R1): antibiotics, cultures,
    SOFA inputs (platelets, bilirubin, PaO2, FiO2, MAP, GCS, vasopressors, ventilation) and ICU stays.

Output (in --out):
    stream.jsonl     canonical stream of all included admissions
    index.csv        per admission: included/reason, ICU (stay_id), record counts by kind
    report.json      totals, adapter rule versions, assumptions

Rules and assumptions are described in adapter/README.md. Stages are the job of the model and the reference; the adapter uses KDIGO creatinine rise thresholds
only in the chronic dialysis exclusion rule (RRT in the first 24 h without a preceding rise, D10.4).
"""
import argparse
import csv
import gzip
import json
import math
import os
from collections import defaultdict
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
ADAPTER_VERSION = '2'      # 2: expert decisions on V1 (D10.4, V.2, V.3); 3 — the same plus sepsis records (--scope all)

CREATININE_ITEM = '50912'                                   # hosp.labevents, mg/dL
UO_ITEMS = {'226559', '226560', '226561', '226584', '226563', '226564', '226565',
            '226567', '226557', '226558', '227488', '227489'}   # as mimic-code kdigo_uo / urine_output
UO_NEGATIVE = {'227488'}                                    # GU Irrigant Volume In — subtracted
WEIGHT_KG = {'226512', '224639'}                            # Admission Weight (Kg), Daily Weight
WEIGHT_LB = {'226531'}                                      # Admission Weight (lbs.)
RRT_ITEMS = {'225802', '225803', '225805', '225809', '225955', '225441'}  # CRRT, CVVHD, PD, CVVHDF, SCUF, Hemodialysis
# D10.4 (expert, 5 November 2026): chronic dialysis / ESRD. Exact codes and prefixes.
ESRD_DX = {('10', 'Z992'), ('10', 'N186'), ('10', 'Z9115'), ('10', 'I120'), ('10', 'I1311'), ('10', 'I132'),
           ('9', 'V4511'), ('9', 'V4512'), ('9', '5856'), ('9', '40301'), ('9', '40311'), ('9', '40391'),
           ('9', '40402'), ('9', '40403'), ('9', '40412'), ('9', '40413'), ('9', '40492'), ('9', '40493')}
ESRD_DX_PREFIX = {('10', 'Z49'), ('9', 'V56')}
TRANSPLANT_DX = {('10', 'Z940'), ('9', 'V420')}               # not excluded, flag only
DIALYSIS_PROC_PREFIX = {('9', '3995'), ('9', '5498'), ('10', '5A1D')}   # hosp.procedures_icd: dialysis, incl. outside the ICU (date only)
EARLY_RRT_H = 24           # RRT in the first 24 h without a preceding creatinine rise — chronic dialysis
RISE_ABS, RISE_ABS_WINDOW_H, RISE_RATIO, RISE_RATIO_WINDOW_D = 0.3, 48, 1.5, 7   # "rise" for this rule (KDIGO)
SYSTEMIC_ROUTES = {'IV', 'IV DRIP', 'IV BOLUS', 'IVPCA', 'PO', 'PO/NG', 'ORAL', 'NG', 'IM', 'SC', 'SUBCUT', 'SL', 'PR'}
IV_ROUTES = {'IV', 'IV DRIP', 'IV BOLUS', 'IVPCA'}
NEPHROTOXIC = {  # name substring (lower case) → class; list confirmed by the expert with additions (V.2)
    'vancomycin': 'glycopeptide', 'gentamicin': 'aminoglycoside', 'tobramycin': 'aminoglycoside',
    'amikacin': 'aminoglycoside', 'streptomycin': 'aminoglycoside',
    'ketorolac': 'nsaid', 'ibuprofen': 'nsaid', 'naproxen': 'nsaid', 'diclofenac': 'nsaid',
    'indomethacin': 'nsaid', 'celecoxib': 'nsaid', 'meloxicam': 'nsaid',
    'amphotericin': 'antifungal', 'acyclovir': 'antiviral', 'foscarnet': 'antiviral', 'ganciclovir': 'antiviral',
    'cidofovir': 'antiviral', 'tenofovir': 'antiviral', 'truvada': 'antiviral',
    'colistin': 'polymyxin', 'polymyxin': 'polymyxin',
    'tacrolimus': 'calcineurin', 'cyclosporine': 'calcineurin',
    'piperacillin': 'piperacillin-tazobactam',
    'cisplatin': 'platinum', 'carboplatin': 'platinum', 'oxaliplatin': 'platinum',
    'ifosfamide': 'ifosfamide', 'methotrexate': 'methotrexate-high-dose',
    'zoledronic': 'bisphosphonate-iv', 'pamidronate': 'bisphosphonate-iv',
    'pentamidine': 'pentamidine', 'lithium': 'lithium',
    'hetastarch': 'hydroxyethyl-starch', 'hydroxyethyl starch': 'hydroxyethyl-starch', 'voluven': 'hydroxyethyl-starch',
    'hespan': 'hydroxyethyl-starch', 'immune globulin': 'ivig', 'gammagard': 'ivig', 'privigen': 'ivig',
    'iohexol': 'contrast', 'iodixanol': 'contrast', 'iopamidol': 'contrast',
    # ACE inhibitors / ARBs — a separate class: they lower GFR haemodynamically, not toxically
    'lisinopril': 'hemodynamic-acei', 'enalapril': 'hemodynamic-acei', 'captopril': 'hemodynamic-acei',
    'ramipril': 'hemodynamic-acei', 'benazepril': 'hemodynamic-acei', 'quinapril': 'hemodynamic-acei',
    'fosinopril': 'hemodynamic-acei', 'perindopril': 'hemodynamic-acei',
    'losartan': 'hemodynamic-arb', 'valsartan': 'hemodynamic-arb', 'irbesartan': 'hemodynamic-arb',
    'candesartan': 'hemodynamic-arb', 'olmesartan': 'hemodynamic-arb', 'telmisartan': 'hemodynamic-arb',
}
NEPHROTOXIC_EXCLUDE = ('alafenamide',)                         # tenofovir alafenamide — not disoproxil
IV_ONLY_CLASSES = {'bisphosphonate-iv', 'ivig', 'methotrexate-high-dose'}
METHOTREXATE_HIGH_DOSE_MG = 500                                # "in high doses"; single dose in mg
# ---------- version 3: records for the sepsis model (document 14, R1) ----------
# The set repeats the inputs of the mimic-code concepts suspicion_of_infection and sofa (303d26c, checked in R2: reference/mimic_code/records.py).
# Antibiotics — as mimic-code antibiotic: a name substring from this list (including mupirocin and the antifungals
# amphotericin, anidulafungin; fluconazole, micafungin, tigecycline, daptomycin, ertapenem are not in it), without drug_type BASE,
# without ophthalmic, otic and topical routes and forms (cream, gel, eye ointment).
ANTIBIOTIC = ('adoxa', 'ala-tet', 'alodox', 'amikacin', 'amikin', 'amoxicill', 'amphotericin', 'anidulafungin', 'ancef',
              'clavulanate', 'ampicillin', 'augmentin', 'avelox', 'avidoxy', 'azactam', 'azithromycin', 'aztreonam', 'axetil',
              'bactocill', 'bactrim', 'bactroban', 'bethkis', 'biaxin', 'bicillin l-a', 'cayston', 'cefazolin', 'cedax',
              'cefoxitin', 'ceftazidime', 'cefaclor', 'cefadroxil', 'cefdinir', 'cefditoren', 'cefepime', 'cefotan', 'cefotetan',
              'cefotaxime', 'ceftaroline', 'cefpodoxime', 'cefpirome', 'cefprozil', 'ceftibuten', 'ceftin', 'ceftriaxone',
              'cefuroxime', 'cephalexin', 'cephalothin', 'cephapririn', 'chloramphenicol', 'cipro', 'ciprofloxacin', 'claforan',
              'clarithromycin', 'cleocin', 'clindamycin', 'cubicin', 'dicloxacillin', 'dirithromycin', 'doryx', 'doxycy', 'duricef',
              'dynacin', 'ery-tab', 'eryped', 'eryc', 'erythrocin', 'erythromycin', 'factive', 'flagyl', 'fortaz', 'furadantin',
              'garamycin', 'gentamicin', 'kanamycin', 'keflex', 'kefzol', 'ketek', 'levaquin', 'levofloxacin', 'lincocin',
              'linezolid', 'macrobid', 'macrodantin', 'maxipime', 'mefoxin', 'metronidazole', 'meropenem', 'methicillin', 'minocin',
              'minocycline', 'monodox', 'monurol', 'morgidox', 'moxatag', 'moxifloxacin', 'mupirocin', 'myrac', 'nafcillin',
              'neomycin', 'nicazel doxy 30', 'nitrofurantoin', 'norfloxacin', 'noroxin', 'ocudox', 'ofloxacin', 'omnicef', 'oracea',
              'oraxyl', 'oxacillin', 'pc pen vk', 'pce dispertab', 'panixine', 'pediazole', 'penicillin', 'periostat', 'pfizerpen',
              'piperacillin', 'tazobactam', 'primsol', 'proquin', 'raniclor', 'rifadin', 'rifampin', 'rocephin', 'smz-tmp',
              'septra', 'septra ds', 'solodyn', 'spectracef', 'streptomycin', 'sulfadiazine', 'sulfamethoxazole', 'trimethoprim',
              'sulfatrim', 'sulfisoxazole', 'suprax', 'synercid', 'tazicef', 'tetracycline', 'timentin', 'tobramycin', 'unasyn',
              'vancocin', 'vancomycin', 'vantin', 'vibativ', 'vibra-tabs', 'vibramycin', 'zinacef', 'zithromax', 'zosyn', 'zyvox')
ANTIBIOTIC_EXCLUDE_NAME = ('cream', 'desensitization', 'ophth oint', 'gel')
ANTIBIOTIC_EXCLUDE_ROUTE = {'OU', 'OS', 'OD', 'AU', 'AS', 'AD', 'TP'}              # and routes containing ear / eye
CULTURE_NOT_ORGANISM = {'90856', '90760'}                     # org_itemid that mimic-code does not count as growth (90760 — CANCELLED)
FIO2_RANGE = ((0.2, 1.0), (20.0, 100.0))                      # fraction or percent; anything else is not FiO2 (as mimic-code bg)
MAP_RANGE = (0.0, 300.0)                                     # open interval, as mimic-code vitalsign
CULTURE_BEFORE_ADMIT_H = 72  # subject cultures within 72 h before admission: suspicion window "culture → antibiotic" (mimic-code)
PLATELETS_ITEM, BILIRUBIN_ITEM = '51265', '50885'            # hosp.labevents: ×10^3/µL, mg/dL
PO2_ITEM, FIO2_LAB_ITEM, BG_SPECIMEN_ITEM = '50821', '50816', '52033'   # blood gases: pO2, FiO2 (%), specimen type
FIO2_CHART_ITEM = '223835'                                   # icu.chartevents Inspired O2 Fraction (% or fraction)
MAP_ITEMS = {'220052': 'invasive', '225312': 'invasive', '220181': 'noninvasive'}   # MAP, mmHg
GCS_ITEMS = {'220739': 'Model GCS Eye', '223900': 'Model GCS Verbal', '223901': 'Model GCS Motor'}
GCS_VERBAL_UNABLE = 'No Response-ETT'                        # intubated: the verbal component is not assessable
VASOPRESSOR_ITEMS = {'221906': 'norepinephrine', '221289': 'epinephrine', '221662': 'dopamine', '221653': 'dobutamine',
                     '221749': 'phenylephrine', '222315': 'vasopressin'}           # icu.inputevents
VENT_ITEMS = {'225792': 'invasive', '225794': 'noninvasive'}  # icu.procedureevents

LB_TO_KG = 0.45359237
WEIGHT_RANGE = (20.0, 300.0)
HISTORY_DAYS = 365
UO_MAX_GAP_H = 24          # if the interval between urine output records is longer, the volume is not distributed and the hours are skipped


def rows(path):
    with gzip.open(path, 'rt', newline='') as f:
        yield from csv.DictReader(f)


def ts(s):
    return datetime.strptime(s, '%Y-%m-%d %H:%M:%S').replace(tzinfo=timezone.utc)


def iso(d):
    return d.strftime('%Y-%m-%dT%H:%M:%S.') + f'{d.microsecond // 1000:03d}Z'


def avail(chart, store):
    """Availability time: storetime, not earlier than charttime."""
    c = ts(chart)
    return max(c, ts(store)) if store else c


def dx_match(codes, exact, prefixes=()):
    return any(c in exact or any(c[0] == v and c[1].startswith(p) for v, p in prefixes) for c in codes)


def creatinine_rise_before(scr, t_end):
    """Whether there was a KDIGO creatinine rise (≥ 0.3 over 48 h or ≥ 1.5 × the 7-day minimum) in values taken before t_end."""
    pts = sorted((t, v) for t, v in scr if t < t_end)
    for j, (tj, vj) in enumerate(pts):
        if any(vj - v >= RISE_ABS for t, v in pts[:j] if (tj - t).total_seconds() <= RISE_ABS_WINDOW_H * 3600):
            return True
        win = [v for t, v in pts[:j] if (tj - t).total_seconds() <= RISE_RATIO_WINDOW_D * 86400]
        if win and vj >= RISE_RATIO * min(win):
            return True
    return False


def hourly_uo(records, intime):
    """Urine output records of one stay → hourly volumes (mL per hour ending at the hour end).

    A record's volume is spread evenly over the interval since the previous record (for the first — since ICU admission).
    An hour is included only if fully covered by intervals; it is available when the last covering record is stored.
    """
    by_time = defaultdict(lambda: [0.0, None])
    for r in records:
        v = float(r['value']) if r['value'] not in ('', None) else None
        if v is None:
            continue
        if r['itemid'] in UO_NEGATIVE and v > 0:
            v = -v
        t = ts(r['charttime'])
        slot = by_time[t]
        slot[0] += v
        a = avail(r['charttime'], r['storetime'])
        slot[1] = a if slot[1] is None else max(slot[1], a)
    hours = {}            # hour end → [volume, covered fraction, availability]
    prev = intime
    for t in sorted(by_time):
        vol, a = by_time[t]
        start = prev
        prev = t
        span = (t - start).total_seconds() / 3600.0
        if span <= 0 or span > UO_MAX_GAP_H:
            continue
        rate = vol / span
        cur = start
        while cur < t:
            end_hour = cur.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
            seg_end = min(end_hour, t)
            frac = (seg_end - cur).total_seconds() / 3600.0
            h = hours.setdefault(end_hour, [0.0, 0.0, a])
            h[0] += rate * frac
            h[1] += frac
            h[2] = max(h[2], a)
            cur = seg_end
    out = []
    for end_hour in sorted(hours):
        vol, cov, a = hours[end_hour]
        if cov < 0.999:
            continue
        out.append((end_hour, max(0.0, round(vol, 1)), max(a, end_hour)))
    return out


def fio2_ok(v):
    return any(lo < v <= hi if lo < 1 else lo <= v <= hi for lo, hi in FIO2_RANGE)


def clean(x):
    return ''.join(ch for ch in x if ch not in '#\n\r').strip()


def sepsis_records(recs, P, hadm_id, subject_id, admit, disch, stays, abx_by_hadm, micro_by_subject, lab_by_subject, bg_specimen,
                   chart_by_hadm, vaso_by_hadm, vent_by_hadm):
    """Version 3 (--scope all): records for the sepsis model. Each has observedAt / startedAt and availableAt."""
    # ICU stays: the unit of mimic-code sofa / sepsis3
    for s in stays:
        sid = f'icu-{P}-{s["stay_id"]}'
        st = ts(s['intime'])
        recs.append({'patient': P, 'model': 'Model ICUStay', 'id': sid, 'availableAt': iso(st), 'startedAt': iso(st),
                     'sourceRef': f'mimic:icustays:{s["stay_id"]}'})
        if s['outtime']:
            en = max(ts(s['outtime']), st)
            recs.append({'patient': P, 'model': 'Model ICUStay', 'id': sid, 'availableAt': iso(en), 'endedAt': iso(en),
                         'sourceRef': f'mimic:icustays:{s["stay_id"]}'})
    # antibiotics: the prescription is available from its start
    for i, r in enumerate(sorted(abx_by_hadm.get(hadm_id, []), key=lambda x: (x['starttime'], x['pharmacy_id']))):
        aid, st = f'abx-{P}-{i + 1}', ts(r['starttime'])
        recs.append({'patient': P, 'model': 'Model Antibiotic', 'id': aid, 'availableAt': iso(st), 'drug': clean(r['drug']),
                     'route': clean(r['route']), 'startedAt': iso(st), 'sourceRef': f'mimic:prescriptions:{r["pharmacy_id"]}'})
        if r['stoptime']:
            en = max(ts(r['stoptime']), st)
            recs.append({'patient': P, 'model': 'Model Antibiotic', 'id': aid, 'availableAt': iso(en), 'endedAt': iso(en),
                         'sourceRef': f'mimic:prescriptions:{r["pharmacy_id"]}'})
    # cultures: the sample is available at sampling time; the result is an update with the same id at result storage time
    spec = defaultdict(list)
    for r in micro_by_subject.get(subject_id, []):
        spec[r['micro_specimen_id']].append(r)
    for msid in sorted(spec, key=lambda k: (spec[k][0]['charttime'] or spec[k][0]['chartdate'], k)):
        rs = spec[msid]
        r0 = rs[0]
        date_only = not r0['charttime']
        drawn = ts(r0['charttime']) if not date_only else datetime.strptime(r0['chartdate'][:10], '%Y-%m-%d').replace(tzinfo=timezone.utc)
        if drawn < admit - timedelta(hours=CULTURE_BEFORE_ADMIT_H) or drawn > disch:
            continue
        if r0['hadm_id'] and r0['hadm_id'] != hadm_id and drawn >= admit:
            continue                          # culture of another admission inside this one
        cid = f'cx-{P}-{msid}'
        rec = {'patient': P, 'model': 'Model Culture', 'id': cid, 'observedAt': iso(drawn), 'availableAt': iso(drawn),
               'sourceRef': f'mimic:microbiologyevents:{msid}', 'specimen': clean(r0['spec_type_desc'])}
        if date_only:
            rec['flag'] = 'dateOnly'
        recs.append(rec)
        stored = [(ts(x['storetime']) if x['storetime'] else None, x) for x in rs]
        grew = lambda x: x['org_name'].strip() and x['org_name'].strip() != 'CANCELLED' and x['org_itemid'] not in CULTURE_NOT_ORGANISM
        pos = sorted(t for t, x in stored if t and grew(x))
        anyt = sorted(t for t, x in stored if t)
        if pos:
            orgs = sorted({clean(x['org_name']) for t, x in stored if grew(x)})
            at, result = max(pos[0], drawn), 'positive'
        elif anyt:
            orgs, at, result = [], max(anyt[-1], drawn), 'negative'
        else:
            continue                          # no result
        upd = {'patient': P, 'model': 'Model Culture', 'id': cid, 'availableAt': iso(at), 'result': result, 'resultAt': iso(at),
               'sourceRef': f'mimic:microbiologyevents:{msid}'}
        if orgs:
            upd['organism'] = '; '.join(orgs)[:200]
        recs.append(upd)
    # SOFA lab inputs: during the stay (own admission or without hadm_id)
    for r in sorted(lab_by_subject.get(subject_id, []), key=lambda x: (x['charttime'], x['labevent_id'])):
        t = ts(r['charttime'])
        if t < admit or t > disch or (r['hadm_id'] and r['hadm_id'] != hadm_id):
            continue
        it, v = r['itemid'], float(r['valuenum'])
        rec = {'patient': P, 'id': f'lab-{P}-{r["labevent_id"]}', 'observedAt': iso(t), 'availableAt': iso(avail(r['charttime'], r['storetime'])),
               'sourceRef': f'mimic:labevents:{r["labevent_id"]}'}
        if it == PLATELETS_ITEM:
            rec['model'] = 'Model Platelets'
        elif it == BILIRUBIN_ITEM:
            rec['model'] = 'Model Bilirubin'
        elif it == PO2_ITEM:
            if bg_specimen.get(r['specimen_id']) != 'ART.':
                continue                      # SOFA — arterial blood only
            rec['model'] = 'Model PaO2'
        else:
            rec['model'] = 'Model FiO2'
            if not fio2_ok(v):
                continue
            v = v / 100.0 if v > 1 else v
            if bg_specimen.get(r['specimen_id']):
                rec['specimen'] = bg_specimen[r['specimen_id']]
        rec['value'] = v                       # no rounding: SOFA thresholds are strict
        recs.append(rec)
    # bedside: MAP, GCS, FiO2
    for r in sorted(chart_by_hadm.get(hadm_id, []), key=lambda x: (x['charttime'], x['itemid'], x['stay_id'])):
        it, t = r['itemid'], ts(r['charttime'])
        rec = {'patient': P, 'id': f'ch-{P}-{r["stay_id"]}-{it}-{t.strftime("%Y%m%d%H%M%S")}', 'observedAt': iso(t),
               'availableAt': iso(avail(r['charttime'], r['storetime'])), 'sourceRef': f'mimic:chartevents:{r["stay_id"]}:{it}:{r["charttime"]}'}
        if it in MAP_ITEMS:
            if not MAP_RANGE[0] < float(r['valuenum']) < MAP_RANGE[1]:
                continue
            rec.update(model='Model MAP', flag=MAP_ITEMS[it], value=float(r['valuenum']))
        elif it in GCS_ITEMS:
            rec['model'] = GCS_ITEMS[it]
            if r['value'] == GCS_VERBAL_UNABLE:
                rec['flag'] = 'unable'
            if r['valuenum']:
                rec['value'] = float(r['valuenum'])
        else:
            v = float(r['valuenum'])
            if not fio2_ok(v):
                continue
            rec.update(model='Model FiO2', value=v / 100.0 if v > 1 else v)
        recs.append(rec)
    # vasopressors: an infusion segment with constant rate; the start is available at the start, the end at the end
    for r in sorted(vaso_by_hadm.get(hadm_id, []), key=lambda x: (x['starttime'], x['itemid'], x['orderid'])):
        st = ts(r['starttime'])
        vid = f'vp-{P}-{r["itemid"]}-{r["orderid"]}-{st.strftime("%Y%m%d%H%M%S")}'
        recs.append({'patient': P, 'model': 'Model Vasopressor', 'id': vid, 'availableAt': iso(st), 'drug': VASOPRESSOR_ITEMS[r['itemid']],
                     'unit': clean(r['rateuom']), 'startedAt': iso(st), 'sourceRef': f'mimic:inputevents:{r["stay_id"]}:{r["orderid"]}:{r["itemid"]}',
                     'value': float(r['rate'])})          # no rounding: threshold 0.1 µg/kg/min
        if r['endtime']:
            en = max(ts(r['endtime']), st)
            recs.append({'patient': P, 'model': 'Model Vasopressor', 'id': vid, 'availableAt': iso(en), 'endedAt': iso(en),
                         'sourceRef': f'mimic:inputevents:{r["stay_id"]}:{r["orderid"]}:{r["itemid"]}'})
    # ventilation
    for i, r in enumerate(sorted(vent_by_hadm.get(hadm_id, []), key=lambda x: x['starttime'])):
        vid, st = f'vent-{P}-{i + 1}', ts(r['starttime'])
        recs.append({'patient': P, 'model': 'Model Ventilation', 'id': vid, 'availableAt': iso(st), 'flag': VENT_ITEMS[r['itemid']],
                     'startedAt': iso(st), 'sourceRef': f'mimic:procedureevents:{r["stay_id"]}:{r["orderid"]}:{r["itemid"]}'})
        if r['endtime']:
            en = max(ts(r['endtime']), st)
            recs.append({'patient': P, 'model': 'Model Ventilation', 'id': vid, 'availableAt': iso(en), 'endedAt': iso(en),
                         'sourceRef': f'mimic:procedureevents:{r["stay_id"]}:{r["orderid"]}:{r["itemid"]}'})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=os.path.join(PROJECT, 'data/mimic-iv-demo/mimic-iv-clinical-database-demo-2.2'))
    ap.add_argument('--out', default=os.path.join(PROJECT, 'data/mimic-iv-demo/stream'))
    ap.add_argument('--scope', choices=('aki', 'all'), default='aki')
    args = ap.parse_args()
    full = args.scope == 'all'
    src = args.src
    os.makedirs(args.out, exist_ok=True)

    patients = {r['subject_id']: r for r in rows(os.path.join(src, 'hosp/patients.csv.gz'))}
    adms = {r['hadm_id']: r for r in rows(os.path.join(src, 'hosp/admissions.csv.gz'))}
    by_subject = defaultdict(list)
    for h in adms.values():
        by_subject[h['subject_id']].append(h)
    stays = defaultdict(list)
    for s in rows(os.path.join(src, 'icu/icustays.csv.gz')):
        stays[s['hadm_id']].append(s)
    stay_hadm = {s['stay_id']: h for h, ss in stays.items() for s in ss}

    dx_by_hadm = defaultdict(set)
    dx_rows = defaultdict(list)                 # for Model Diagnosis records (AKI v2.15)
    for r in rows(os.path.join(src, 'hosp/diagnoses_icd.csv.gz')):
        dx_by_hadm[r['hadm_id']].add((r['icd_version'], r['icd_code'].strip()))
        dx_rows[r['hadm_id']].append(r)

    scr_by_subject = defaultdict(list)
    lab_by_subject = defaultdict(list)          # version 3: platelets, bilirubin, blood gases
    bg_specimen = {}                            # specimen_id → specimen type (ART., VEN., …)
    for r in rows(os.path.join(src, 'hosp/labevents.csv.gz')):
        if r['itemid'] == CREATININE_ITEM and r['valuenum']:
            scr_by_subject[r['subject_id']].append(r)
        elif full and r['itemid'] == BG_SPECIMEN_ITEM:
            bg_specimen[r['specimen_id']] = r['value'].strip()
        elif full and r['itemid'] in (PLATELETS_ITEM, BILIRUBIN_ITEM, PO2_ITEM, FIO2_LAB_ITEM) and r['valuenum']:
            lab_by_subject[r['subject_id']].append(r)

    uo_by_stay = defaultdict(list)
    for r in rows(os.path.join(src, 'icu/outputevents.csv.gz')):
        if r['itemid'] in UO_ITEMS:
            uo_by_stay[r['stay_id']].append(r)

    weight_by_hadm = defaultdict(list)
    chart_by_hadm = defaultdict(list)           # version 3: MAP, GCS, FiO2
    for r in rows(os.path.join(src, 'icu/chartevents.csv.gz')):
        if full and (r['itemid'] in MAP_ITEMS or r['itemid'] in GCS_ITEMS or r['itemid'] == FIO2_CHART_ITEM):
            if r['valuenum'] or r['value'] == GCS_VERBAL_UNABLE:
                chart_by_hadm[r['hadm_id']].append(r)
            continue
        if r['itemid'] in WEIGHT_KG or r['itemid'] in WEIGHT_LB:
            if not r['valuenum']:
                continue
            kg = float(r['valuenum']) * (LB_TO_KG if r['itemid'] in WEIGHT_LB else 1.0)
            if WEIGHT_RANGE[0] <= kg <= WEIGHT_RANGE[1]:
                weight_by_hadm[r['hadm_id']].append((r, round(kg, 1)))

    dialysis_proc_dates = defaultdict(list)
    for r in rows(os.path.join(src, 'hosp/procedures_icd.csv.gz')):
        if any(r['icd_version'] == v and r['icd_code'].startswith(c) for v, c in DIALYSIS_PROC_PREFIX):
            dialysis_proc_dates[r['hadm_id']].append(datetime.strptime(r['chartdate'], '%Y-%m-%d').replace(tzinfo=timezone.utc))

    rrt_by_hadm = defaultdict(list)
    for r in rows(os.path.join(src, 'icu/procedureevents.csv.gz')):
        if r['itemid'] in RRT_ITEMS and r['starttime']:
            rrt_by_hadm[r['hadm_id']].append(r)

    ntx_by_hadm = defaultdict(list)
    for r in rows(os.path.join(src, 'hosp/prescriptions.csv.gz')):
        if not r['starttime'] or r['route'].strip().upper() not in SYSTEMIC_ROUTES:
            continue
        name = r['drug'].lower()
        if any(x in name for x in NEPHROTOXIC_EXCLUDE):
            continue
        cls = next((c for k, c in NEPHROTOXIC.items() if k in name), None)
        if cls in IV_ONLY_CLASSES and r['route'].strip().upper() not in IV_ROUTES:
            continue
        if cls == 'methotrexate-high-dose':
            try:
                dose = float(r['dose_val_rx'])
            except ValueError:
                continue
            if r['dose_unit_rx'].strip().lower() != 'mg' or dose < METHOTREXATE_HIGH_DOSE_MG:
                continue
        if cls:
            ntx_by_hadm[r['hadm_id']].append((r, cls))

    abx_by_hadm, micro_by_subject, vaso_by_hadm, vent_by_hadm = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    if full:
        for r in rows(os.path.join(src, 'hosp/prescriptions.csv.gz')):
            name, route = r['drug'].lower(), r['route']
            # as mimic-code antibiotic: a row without a route is not taken (NULL in NOT IN); route comparison is exact
            if (not r['starttime'] or not route or r['drug_type'] == 'BASE' or route in ANTIBIOTIC_EXCLUDE_ROUTE
                    or 'ear' in route.lower() or 'eye' in route.lower() or any(x in name for x in ANTIBIOTIC_EXCLUDE_NAME)):
                continue
            if any(x in name for x in ANTIBIOTIC):
                abx_by_hadm[r['hadm_id']].append(r)
        for r in rows(os.path.join(src, 'hosp/microbiologyevents.csv.gz')):
            micro_by_subject[r['subject_id']].append(r)
        for r in rows(os.path.join(src, 'icu/inputevents.csv.gz')):
            if r['itemid'] in VASOPRESSOR_ITEMS and r['starttime'] and r['rate']:
                vaso_by_hadm[r['hadm_id']].append(r)
        for r in rows(os.path.join(src, 'icu/procedureevents.csv.gz')):
            if r['itemid'] in VENT_ITEMS and r['starttime']:
                vent_by_hadm[r['hadm_id']].append(r)

    out, index = [], []
    totals = defaultdict(int)
    for hadm_id in sorted(adms):
        h = adms[hadm_id]
        P = f'M{hadm_id}'
        admit, disch = ts(h['admittime']), ts(h['dischtime'])
        if h.get('edregtime'):
            admit = min(admit, ts(h['edregtime']))   # emergency department labs belong to this admission
        recs = []
        pt = patients.get(h['subject_id'], {})
        age = None
        if pt.get('anchor_age'):
            age = int(pt['anchor_age']) + (admit.year - int(pt['anchor_year']))
        prec = {'patient': P, 'model': 'Model Patient', 'admittedAt': iso(admit), 'dischargedAt': iso(disch)}
        # AKI v2.15: age and sex are data; the imputed baseline (MDRD) and the CKD sign are computed by the model.
        # Age in MIMIC is de-identified via anchor_age / anchor_year — converting it to age at admission here is an interface step
        if age is not None:
            prec['age'] = age
        if pt.get('gender') in ('F', 'M'):
            prec['sex'] = pt['gender']
        recs.append(prec)
        prior_hadm = [x['hadm_id'] for x in by_subject[h['subject_id']] if ts(x['admittime']) < ts(h['admittime'])]
        dx_now = dx_by_hadm.get(hadm_id, set())
        dx_prior = set().union(*(dx_by_hadm.get(x, set()) for x in prior_hadm)) if prior_hadm else set()
        scr_pts = []            # (sampling time, value) of this admission and history — for the early RRT rule

        # creatinine: the admission + subject history for a year before admission
        n_scr = n_scr_hist = 0
        for r in scr_by_subject.get(h['subject_id'], []):
            t = ts(r['charttime'])
            if t > disch or t < admit - timedelta(days=HISTORY_DAYS):
                continue
            in_stay = t >= admit
            if r['hadm_id'] == hadm_id:
                setting = 'inpatient'
            elif not r['hadm_id']:
                # without hadm_id: before admission — outpatient; during the stay — emergency department of this admission
                setting = 'inpatient' if in_stay else 'outpatient'
            else:
                other = adms.get(r['hadm_id'])
                if in_stay or (other is not None and ts(other['admittime']) >= admit):
                    continue                      # another admission within this one — not history
                setting = 'inpatient'             # previous admission
            recs.append({'patient': P, 'model': 'Model Creatinine', 'id': f'scr-{P}-{r["labevent_id"]}',
                         'observedAt': iso(t), 'availableAt': iso(avail(r['charttime'], r['storetime'])),
                         'setting': setting, 'sourceRef': f'mimic:labevents:{r["labevent_id"]}', 'value': float(r['valuenum'])})
            scr_pts.append((t, float(r['valuenum'])))
            if in_stay:
                n_scr += 1
            else:
                n_scr_hist += 1

        # ICD diagnoses of this and previous admissions — as is, without filtering by a code set (AKI v2.15):
        # observedAt — admission to that hospitalization, availableAt — its discharge (codes are assigned at discharge)
        for hx in prior_hadm + [hadm_id]:
            ha = adms[hx]
            for r in dx_rows.get(hx, []):
                recs.append({'patient': P, 'model': 'Model Diagnosis', 'id': f'dx-{P}-{hx}-{r["seq_num"]}',
                             'observedAt': iso(ts(ha['admittime'])), 'availableAt': iso(ts(ha['dischtime'])),
                             'sourceRef': f'mimic:diagnoses_icd:{hx}:{r["seq_num"]}',
                             'icdVersion': r['icd_version'], 'code': r['icd_code'].strip()})

        # weight
        for i, (r, kg) in enumerate(sorted(weight_by_hadm.get(hadm_id, []), key=lambda x: x[0]['charttime'])):
            recs.append({'patient': P, 'model': 'Model Weight', 'id': f'w-{P}-{i + 1}', 'observedAt': iso(ts(r['charttime'])),
                         'availableAt': iso(avail(r['charttime'], r['storetime'])),
                         'sourceRef': f'mimic:chartevents:{r["stay_id"]}:{r["itemid"]}:{r["charttime"]}', 'value': kg})

        # hourly urine output, per ICU stay
        n_uo = 0
        for s in stays.get(hadm_id, []):
            for end_hour, vol, a in hourly_uo(uo_by_stay.get(s['stay_id'], []), ts(s['intime'])):
                recs.append({'patient': P, 'model': 'Model UrineOutput', 'id': f'uo-{P}-{s["stay_id"]}-{end_hour.strftime("%Y%m%d%H")}',
                             'observedAt': iso(end_hour), 'availableAt': iso(a),
                             'sourceRef': f'mimic:outputevents:{s["stay_id"]}:hourly', 'value': vol})
                n_uo += 1

        # RRT: the start is available at the start, the end at the end (assumption)
        for i, r in enumerate(sorted(rrt_by_hadm.get(hadm_id, []), key=lambda x: x['starttime'])):
            rid = f'rrt-{P}-{i + 1}'
            st = ts(r['starttime'])
            recs.append({'patient': P, 'model': 'Model RRT', 'id': rid, 'availableAt': iso(st), 'startedAt': iso(st),
                         'sourceRef': f'mimic:procedureevents:{r["orderid"]}:{r["itemid"]}'})
            if r['endtime']:
                en = max(ts(r['endtime']), st)
                recs.append({'patient': P, 'model': 'Model RRT', 'id': rid, 'availableAt': iso(en), 'endedAt': iso(en),
                             'sourceRef': f'mimic:procedureevents:{r["orderid"]}:{r["itemid"]}'})

        # nephrotoxic drugs (prescriptions)
        for i, (r, cls) in enumerate(sorted(ntx_by_hadm.get(hadm_id, []), key=lambda x: x[0]['starttime'])):
            nid = f'ntx-{P}-{i + 1}'
            st = ts(r['starttime'])
            drug = ''.join(ch for ch in r['drug'] if ch not in '#\n\r').strip()
            recs.append({'patient': P, 'model': 'Model Nephrotoxic', 'id': nid, 'availableAt': iso(st), 'drug': f'{drug} ({cls})',
                         'startedAt': iso(st), 'sourceRef': f'mimic:prescriptions:{r["pharmacy_id"]}'})
            if r['stoptime']:
                en = max(ts(r['stoptime']), st)
                recs.append({'patient': P, 'model': 'Model Nephrotoxic', 'id': nid, 'availableAt': iso(en), 'endedAt': iso(en),
                             'sourceRef': f'mimic:prescriptions:{r["pharmacy_id"]}'})

        if full:
            sepsis_records(recs, P, hadm_id, h['subject_id'], admit, disch, stays.get(hadm_id, []), abx_by_hadm, micro_by_subject,
                           lab_by_subject, bg_specimen, chart_by_hadm, vaso_by_hadm, vent_by_hadm)

        # D10.4: chronic dialysis — a code in previous admissions or RRT in the first 24 h without a preceding rise.
        # A code only in this admission — kept (AKI may progress to dialysis dependence), with a flag.
        reason, flags = '', []
        # RRT start: ICU procedures (exact time) and admission procedures (date, taken as the start of the day)
        rrt_starts = sorted([ts(r['starttime']) for r in rrt_by_hadm.get(hadm_id, [])] + dialysis_proc_dates.get(hadm_id, []))
        if dx_match(dx_prior, ESRD_DX, ESRD_DX_PREFIX):
            reason = 'esrd_dx_prior_admission'
        elif rrt_starts and rrt_starts[0] <= admit + timedelta(hours=EARLY_RRT_H) and not creatinine_rise_before(scr_pts, rrt_starts[0]):
            reason = 'rrt_first24h_no_rise'
        elif dx_match(dx_now, ESRD_DX, ESRD_DX_PREFIX):
            flags.append('esrd_dx_current_review')
        if dx_match(dx_now | dx_prior, TRANSPLANT_DX):
            flags.append('kidney_transplant')
        if not reason and n_scr == 0 and n_uo == 0:
            reason = 'no_creatinine_no_uo'
        counts = defaultdict(int)
        for x in recs:
            counts[x['model']] += 1
        extra = {k: counts[m] for k, m in (('antibiotic', 'Model Antibiotic'), ('culture', 'Model Culture'))} if full else {}
        index.append({'patient': P, 'hadm_id': hadm_id, 'subject_id': h['subject_id'], 'included': int(not reason),
                      'reason': reason or '', 'flags': ';'.join(flags), 'icu_stays': ';'.join(s['stay_id'] for s in stays.get(hadm_id, [])),
                      'admittedAt': iso(admit), 'dischargedAt': iso(disch), 'creatinine': n_scr, 'creatinine_history': n_scr_hist,
                      'uo_hours': n_uo, 'weights': counts['Model Weight'], 'rrt': len(rrt_by_hadm.get(hadm_id, [])),
                      'nephrotoxic': len(ntx_by_hadm.get(hadm_id, [])), 'diagnoses': counts['Model Diagnosis'], **extra})
        totals['admissions'] += 1
        if reason:
            totals['excluded_' + reason] += 1
            continue
        totals['included'] += 1
        for fl in flags:
            totals['flag_' + fl] += 1
        for k, v in counts.items():
            totals[k] += v
        out.extend(recs)

    with open(os.path.join(args.out, 'stream.jsonl'), 'w') as f:
        for x in out:
            f.write(json.dumps(x, ensure_ascii=False) + '\n')
    with open(os.path.join(args.out, 'index.csv'), 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(index[0].keys()))
        w.writeheader()
        w.writerows(index)
    report = {'adapterVersion': '3' if full else ADAPTER_VERSION, 'scope': args.scope, 'source': os.path.relpath(src, PROJECT), 'totals': dict(totals),
              'rules': {'creatinineItem': CREATININE_ITEM, 'uoItems': sorted(UO_ITEMS), 'uoMaxGapHours': UO_MAX_GAP_H,
                        'weightItemsKg': sorted(WEIGHT_KG), 'weightItemsLb': sorted(WEIGHT_LB), 'rrtItems': sorted(RRT_ITEMS),
                        'esrdDx': sorted('/'.join(x) for x in ESRD_DX), 'esrdDxPrefix': sorted('/'.join(x) for x in ESRD_DX_PREFIX),
                        'esrdRule': 'exclude if ESRD dx in a prior admission, or first RRT within earlyRrtHours of admission '
                                    'without a prior creatinine rise; ESRD dx only in this admission -> flag esrd_dx_current_review',
                        'earlyRrtHours': EARLY_RRT_H, 'dialysisProcPrefix': sorted('/'.join(x) for x in DIALYSIS_PROC_PREFIX), 'riseRule': {'abs': RISE_ABS, 'absWindowHours': RISE_ABS_WINDOW_H,
                                                                   'ratio': RISE_RATIO, 'ratioWindowDays': RISE_RATIO_WINDOW_D},
                        'transplantDx': sorted('/'.join(x) for x in TRANSPLANT_DX),
                        'historyDays': HISTORY_DAYS, 'nephrotoxic': NEPHROTOXIC, 'nephrotoxicExclude': list(NEPHROTOXIC_EXCLUDE),
                        'ivOnlyClasses': sorted(IV_ONLY_CLASSES), 'methotrexateHighDoseMg': METHOTREXATE_HIGH_DOSE_MG,
                        'systemicRoutes': sorted(SYSTEMIC_ROUTES),
                        'diagnoses': 'all ICD codes of this and prior admissions; observedAt = admission, availableAt = discharge; '
                                     'imputed baseline (MDRD) and CKD sign are computed by the model (AKI v2.15)'}}
    if full:
        report['rules']['sepsis'] = {
            'antibiotic': list(ANTIBIOTIC), 'antibioticExcludeName': list(ANTIBIOTIC_EXCLUDE_NAME),
            'antibioticExcludeRoute': sorted(ANTIBIOTIC_EXCLUDE_ROUTE), 'cultureNotOrganism': sorted(CULTURE_NOT_ORGANISM),
            'fio2Range': FIO2_RANGE, 'mapRange': MAP_RANGE, 'cultureBeforeAdmitHours': CULTURE_BEFORE_ADMIT_H,
            'plateletsItem': PLATELETS_ITEM, 'bilirubinItem': BILIRUBIN_ITEM, 'po2Item': PO2_ITEM, 'fio2LabItem': FIO2_LAB_ITEM,
            'bgSpecimenItem': BG_SPECIMEN_ITEM, 'fio2ChartItem': FIO2_CHART_ITEM, 'mapItems': MAP_ITEMS, 'gcsItems': GCS_ITEMS,
            'gcsVerbalUnable': GCS_VERBAL_UNABLE, 'vasopressorItems': VASOPRESSOR_ITEMS, 'ventItems': VENT_ITEMS,
            'cultureResult': 'positive at the first storetime of a row with org_name; otherwise negative at the last storetime',
            'pao2': 'arterial only (specimen ART.); specimen of FiO2 lab passed in specimen'}
    with open(os.path.join(args.out, 'report.json'), 'w') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(json.dumps(report['totals'], ensure_ascii=False))


if __name__ == '__main__':
    main()
