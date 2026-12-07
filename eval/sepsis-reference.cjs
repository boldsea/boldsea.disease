#!/usr/bin/env node
// Sepsis model (exports) against the base implementation reference/sepsis and mimic-code (document 14, K3, K8).
// Mismatches are sorted into classes; the class is assigned by the grounds of both sides (record ids).
//
//   node eval/sepsis-reference.cjs <exports dir> [--base reference/sepsis/out] [--mimic reference/mimic_code/out] [--json out.json]
//
// Model and base use the same records (stream v3), the antibiotic id is shared. The base was checked against mimic-code separately
// (reference/sepsis/compare.py: suspicion 876 of 877, sepsis by stay 60 / 60 after data alignment).
//   suspicion — by antibiotic: whether there is a pair, suspicion time;
//   sepsis — by admission: model — a SepsisCase case; base — Sepsis-3 in at least one ICU stay;
//     mimic-code — sepsis_by_hadm.sepsis3;
//   onset — the model's sepsisOnsetAt against the base's suspicion time of the first stay with sepsis.
//
// Classes (the sides' definitions differ on purpose, document 14, "Result R3"):
//   def:icu_only    — base and mimic-code assess sepsis only for antibiotics started in ICU; the model — for all;
//   def:icu_grid    — antibiotic in ICU, but the SOFA window (from suspicion time) is entirely before ICU admission: base and
//                     mimic-code compute SOFA only over stay hours, the model — over all records in the window;
//   cx:date_only    — culture with a date only (midnight): the model takes the earliest culture by time, the base — by day
//                     preferring a culture with a time;
//   cx:choice       — a different timed culture was chosen;
//   K6:not_assessable / K6:baseline — the model makes no inference with a non-assessable component or with a measured
//                     baseline score, mimic-code assumes 0;
//   other           — unexplained (reviewed manually).
'use strict';
const fs = require('fs');
const path = require('path');
const { exportsIn, load, ms, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const base = opt('--base', path.join(__dirname, '..', 'reference/sepsis/out'));
const mimic = opt('--mimic', path.join(__dirname, '..', 'reference/mimic_code/out'));
const jsonOut = opt('--json', null);

const csv = f => {
  const [h, ...rows] = fs.readFileSync(f, 'utf8').trim().split('\n');
  const cols = h.split(',');
  return rows.map(line => {
    const out = [], re = /("([^"]|"")*"|[^,]*)(,|$)/g;
    let m; while ((m = re.exec(line)) && out.length < cols.length) { out.push(m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]); if (!m[3]) break; }
    return Object.fromEntries(cols.map((c, i) => [c, out[i] ?? '']));
  });
};
const bs = csv(path.join(base, 'suspicion.csv'));
const bst = csv(path.join(base, 'sepsis_by_stay.csv'));
const mh = new Map(csv(path.join(mimic, 'sepsis_by_hadm.csv')).filter(r => r.included === '1').map(r => [r.patient, r]));
const bSus = new Map(bs.map(r => [r.antibiotic, r]));
const bSep = new Map();   // patient → first stay with sepsis
for (const r of bst) if (r.sepsis3 === '1') { const p = bSep.get(r.patient); if (!p || r.suspected_infection_time < p.suspected_infection_time) bSep.set(r.patient, r); }
const truthy = v => ['1', 'true', true, 1].includes(v);

const T = tally();
const S = { antibiotics: 0, suspectedBoth: 0, suspectedModelOnly: 0, suspectedBaseOnly: 0, timeAgree: 0, timeClasses: {},
  patients: 0, combos: {}, sepsisBoth: 0, sepsisModelOnly: 0, sepsisBaseOnly: 0, modelOnlyClasses: {}, baseOnlyClasses: {},
  modelVsMimic: { both: 0, modelOnly: 0, mimicOnly: 0, neither: 0 }, baseVsMimic: { both: 0, baseOnly: 0, mimicOnly: 0, neither: 0 },
  onsetAgree: 0, onsetClasses: {}, onsetDiffH: [] };
const cls = (bucket, k) => { S[bucket][k] = (S[bucket][k] || 0) + 1; };

for (const file of exportsIn(dir)) {
  const g = load(file);
  const P = g.patient;
  S.patients++;
  const dateOnly = cx => cx !== undefined && cx !== '' && g.cur(cx, 'flag') === 'dateOnly';
  // --- suspicion by antibiotic ---
  for (const x of g.individuals) {
    if (x.model !== 'Model Antibiotic') continue;
    const b = bSus.get(x.id);
    if (!b) { T.inc('антибиотик модели без строки базы', `${P}:${x.id}`); continue; }
    S.antibiotics++;
    const ms_ = g.cur(x.id, 'suspicionAt'), mb = b.suspected === '1';
    if (ms_ && mb) {
      S.suspectedBoth++;
      if (ms(ms_) === ms(b.suspected_infection_time)) { S.timeAgree++; continue; }
      const mc = g.cur(x.id, 'pairCulture');
      const k = dateOnly(mc) || dateOnly(b.culture) ? 'cx:date_only' : mc !== b.culture ? 'cx:choice' : 'other';
      cls('timeClasses', k);
      T.inc(`подозрение: время расходится — ${k}`, `${P}:${x.id} ${ms_} / ${b.suspected_infection_time}`);
    } else if (ms_) { S.suspectedModelOnly++; T.inc('подозрение только у модели', `${P}:${x.id}`); }
    else if (mb) {
      S.suspectedBaseOnly++;
      const k = dateOnly(b.culture) ? 'cx:date_only' : 'other';
      T.inc(`подозрение только у базы — ${k}`, `${P}:${x.id} посев ${b.culture} ${b.culture_time}`);
    }
  }
  // --- sepsis by admission ---
  const c = g.of('SepsisCase')[0];
  const bb = bSep.get(P);
  const m = mh.get(P);
  const D = !!c, B = !!bb, M = !!(m && m.sepsis3 === '1');
  const combo = `модель ${D ? '+' : '−'} база ${B ? '+' : '−'} mimic ${M ? '+' : '−'}`;
  S.combos[combo] = (S.combos[combo] || 0) + 1;
  if (m) {
    S.modelVsMimic[D && M ? 'both' : D ? 'modelOnly' : M ? 'mimicOnly' : 'neither']++;
    S.baseVsMimic[B && M ? 'both' : B ? 'baseOnly' : M ? 'mimicOnly' : 'neither']++;
    if (B !== M) T.inc(`база и mimic-code расходятся (${combo})`, P);
  }
  if (c && bb) {
    S.sepsisBoth++;
    const on = g.cur(c, 'onsetSuspicion');
    const d = (ms(g.cur(c, 'sepsisOnsetAt')) - ms(bb.suspected_infection_time)) / 3600e3;
    if (d === 0) { S.onsetAgree++; continue; }
    S.onsetDiffH.push(+d.toFixed(2));
    const bAbx = JSON.parse(bb.basis || '{}').antibiotic;
    let k;
    if (on !== bAbx && !truthy(g.cur(on, 'inIcu'))) k = 'def:icu_only';       // early model suspicion outside ICU
    else if (on === bAbx) k = dateOnly(g.cur(on, 'pairCulture')) || dateOnly(JSON.parse(bb.basis || '{}').culture) ? 'cx:date_only' : 'cx:choice';
    else k = dateOnly(g.cur(on, 'pairCulture')) ? 'cx:date_only' : 'other';
    cls('onsetClasses', k);
    T.inc(`начало расходится — ${k}`, `${P} ${d.toFixed(1)} ч`);
  } else if (c) {
    S.sepsisModelOnly++;
    const a = g.cur(c, 'onsetSuspicion');
    // does the model have a suspicion with met in ICU? otherwise — only outside ICU (base and mimic do not assess those)
    const icuMet = g.ofModel('Model Antibiotic').filter(x => g.cur(x, 'sepsisStatus') === 'met' && truthy(g.cur(x, 'inIcu')));
    const firstIcu = Math.min(...g.ofModel('Model ICUStay').map(x => ms(g.cur(x, 'startedAt'))));
    const k = !icuMet.length ? 'def:icu_only'
      : icuMet.every(x => ms(g.cur(x, 'sofaWindowEnd')) < firstIcu) ? 'def:icu_grid' : 'other';
    cls('modelOnlyClasses', k);
    T.inc(`сепсис только у модели — ${k}`, `${P}:${a}`);
  } else if (bb) {
    S.sepsisBaseOnly++;
    const abx = JSON.parse(bb.basis || '{}').antibiotic;
    const st = abx ? String(g.cur(abx, 'sepsisStatus')) : 'нет';
    const k = st === 'notAssessable' ? 'К6:not_assessable' : st === 'notMet' ? 'К6:baseline' : g.cur(abx, 'suspicionAt') ? 'other' : 'suspicion';
    cls('baseOnlyClasses', k);
    T.inc(`сепсис только у базы — ${k} (sepsisStatus модели = ${st})`, `${P}:${abx}`);
  }
}
S.onsetDiffH.sort((a, b) => a - b);
console.log(JSON.stringify(S, null, 1));
T.print('\n=== классы ===');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary: S, classes: Object.fromEntries(T.entries()) }, null, 1));
