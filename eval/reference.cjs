// Script 5 of document 12: Z9 rough check of the model against the prospective reference in reference/ (same baselinePolicy).
// No threshold: the goal is to find implementation errors. Each mismatch is printed for manual classification:
// model error / different definition / reference error.
//
//   node eval/reference.cjs <model exports> <reference dir> [--hours 1]
// Reference: reference/.venv/bin/python -m reference --stream <stream> --variant prospective --policy min7d --out <dir>
'use strict';
const fs = require('fs');
const path = require('path');
const { exportsIn, load, ms, num, tally } = require('./lib.cjs');

const [dir, refDir] = process.argv.slice(2);
if (!dir || !refDir) { console.error('need model exports and the reference dir'); process.exit(2); }
const hArg = process.argv.indexOf('--hours');
const TOL = (hArg > 0 ? +process.argv[hArg + 1] : 1) * 3600e3; // tolerance for moments — the tick step

function csv(file) {
  const [head, ...rows] = fs.readFileSync(file, 'utf8').trim().split('\n');
  const h = head.split(',');
  return rows.map(r => Object.fromEntries(r.split(',').map((v, i) => [h[i], v])));
}
const refPat = new Map(csv(path.join(refDir, 'patients.csv')).map(r => [r.patient, r]));
const refEp = new Map(), refTr = new Map();
for (const r of csv(path.join(refDir, 'episodes.csv'))) { if (!refEp.has(r.patient)) refEp.set(r.patient, []); refEp.get(r.patient).push(r); }
for (const r of csv(path.join(refDir, 'transitions.csv'))) { const k = r.patient + '|' + r.episode; if (!refTr.has(k)) refTr.set(k, []); refTr.get(k).push(r); }

const D = tally(5); // mismatches
const cross = new Map(); // "model|reference" of the max stage
const C = { patients: 0, agreeMax: 0, agreeEpisodes: 0, episodes: 0 };
const hours = (x, y) => (x === undefined || y === undefined || isNaN(x) || isNaN(y) ? undefined : (x - y) / 3600e3);
const onsetErr = [], firstErr = [];

for (const file of exportsIn(dir)) {
  const g = load(file), P = g.patient, rp = refPat.get(P);
  if (!rp) { D.inc('пациента нет в эталоне', P); continue; }
  C.patients++;
  if (rp.excluded) D.inc(`эталон исключил пациента (${rp.excluded})`, P);
  const cases = g.of('AKICase').sort((a, b) => num(a.split(' N').pop()) - num(b.split(' N').pop()));
  const mMax = Math.max(0, ...cases.map(c => Math.max(0, ...g.hist(c, 'stage').filter(e => !e.deleted).map(e => num(e.value)))));
  const rMax = num(rp.maxStage);
  cross.set(`${mMax}|${rMax}`, (cross.get(`${mMax}|${rMax}`) || 0) + 1);
  if (mMax === rMax) C.agreeMax++; else D.inc(`максимальная стадия: модель ${mMax}, эталон ${rMax}`, P);
  const eps = refEp.get(P) || [];
  if (eps.length === cases.length) C.agreeEpisodes++; else D.inc(`число эпизодов: модель ${cases.length}, эталон ${eps.length}`, P);
  for (let i = 0; i < Math.min(eps.length, cases.length); i++) {
    const c = cases[i], e = eps[i], where = `${P}:N${i + 1}`;
    C.episodes++;
    const mOn = ms(g.cur(c, 'onsetAt')), rOn = ms(e.onsetAt);
    const dOn = hours(mOn, rOn);
    if (dOn !== undefined) onsetErr.push(dOn);
    if (dOn === undefined || Math.abs(dOn) * 3600e3 > TOL) D.inc('начало эпизода расходится больше допуска', `${where} ${dOn === undefined ? 'нет' : dOn.toFixed(1) + ' ч'}`);
    const mRes = g.cur(c, 'resolvedAt'), rRes = e.resolvedAt || undefined;
    // hint for classification: the reference ends the episode on a value the model still treats as abnormal
    // (before v2.8: creatinine > resolutionFactor × caseBaseline is abnormal; F2, F10)
    const factor = num(g.cur('AKI Settings', 'resolutionFactor')), cb = num(g.cur(c, 'caseBaseline'));
    const rv = e.resolvedId ? num(g.cur(e.resolvedId, 'value')) : undefined;
    const byFactor = rv !== undefined && cb !== undefined && rv > factor * cb;
    // AKI v2.8 (Ss7.2 in the model, no resolutionFactor): an episode closed by the model was not closed by the reference due to creatinine
    // taken in the hold window but available only after the end was confirmed — the model does not revise a closed episode
    const hold = num(g.cur('AKI Settings', 'resolutionHold'));
    const lateInHold = !Number.isFinite(factor) && mRes && !rRes && g.ofModel('Model Creatinine').some(s =>
      ms(g.cur(s, 'observedAt')) > ms(mRes) && ms(g.cur(s, 'observedAt')) <= ms(mRes) + hold * 1e3 && ms(g.cur(s, 'availableAt')) > ms(mRes) + hold * 1e3);
    const hint = byFactor ? ' — определение: значение конца эталона > resolutionFactor × caseBaseline'
      : lateInHold ? ' — поздний результат в окне удержания после подтверждения конца (закрытый эпизод не пересматривается)' : '';
    if ((mRes === undefined) !== (rRes === undefined)) D.inc(`разрешение: модель ${mRes ? 'есть' : 'нет'}, эталон ${rRes ? 'есть' : 'нет'} (${e.endStatus})${hint}`, where);
    else if (mRes && Math.abs(ms(mRes) - ms(rRes)) > TOL) D.inc(`момент разрешения расходится больше допуска${hint}`, `${where} ${hours(ms(mRes), ms(rRes)).toFixed(1)} ч`);
    const mEpMax = Math.max(0, ...g.hist(c, 'stage').filter(x => !x.deleted).map(x => num(x.value)));
    if (mEpMax !== num(e.maxStage)) D.inc(`стадия эпизода: модель ${mEpMax}, эталон ${e.maxStage}`, where);
    // first transition: moment on the observation scale
    const first = g.hist(c, 'stage')[0];
    const tr = (refTr.get(P + '|' + e.episode) || [])[0];
    if (first && tr) {
      const d = hours(ms(g.cur(first.id, 'stageObservedAt') || (g.hist(first.id, 'stageObservedAt')[0] || {}).value), ms(tr.stageObservedAt));
      if (d !== undefined) firstErr.push(d);
      if (d === undefined || Math.abs(d) * 3600e3 > TOL) D.inc('момент первого перехода расходится больше допуска', `${where} ${d === undefined ? 'нет' : d.toFixed(1) + ' ч'}`);
      if (first.value !== tr.stage) D.inc(`первая стадия: модель ${first.value}, эталон ${tr.stage}`, where);
    }
  }
}

const q = (arr, p) => { if (!arr.length) return '—'; const s = arr.map(Math.abs).sort((u, w) => u - w); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))].toFixed(2); };
console.log(`пациентов ${C.patients}; совпала максимальная стадия у ${C.agreeMax} (${(C.agreeMax / C.patients * 100).toFixed(1)} %); число эпизодов — у ${C.agreeEpisodes}; эпизодов в сравнении ${C.episodes}`);
console.log(`|ошибка начала эпизода|, ч: медиана ${q(onsetErr, 0.5)}, p90 ${q(onsetErr, 0.9)}, макс ${q(onsetErr, 1)}`);
console.log(`|ошибка момента первого перехода|, ч: медиана ${q(firstErr, 0.5)}, p90 ${q(firstErr, 0.9)}, макс ${q(firstErr, 1)}`);
console.log('\nмаксимальная стадия, строки — модель, столбцы — эталон:');
console.log('     ' + [0, 1, 2, 3].map(r => String(r).padStart(5)).join(''));
for (const m of [0, 1, 2, 3]) console.log(String(m).padStart(5) + [0, 1, 2, 3].map(r => String(cross.get(`${m}|${r}`) || 0).padStart(5)).join(''));
D.print('\n=== расхождения для классификации ===');
