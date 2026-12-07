#!/usr/bin/env node
// Comparison with SQL on demo admissions (R6): model (export of the AKI + sepsis run), base reference/sepsis
// (mimic-code conventions, own implementation) and mimic-code (sepsis_by_hadm, max_stage_by_hadm). Markdown table.
//
//   node eval/demo-compare.cjs <exports dir> P1 P2 … [--base reference/sepsis/out] [--mimic reference/mimic_code/out]
//
// Explanation of a mismatch — by the model's grounds, with the same classes as in eval/sepsis-reference.cjs (document 15, K8):
//   def:icu_only — onset antibiotic not in ICU; cx:date_only — pair culture has a date only; K6 — "not assessable".
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./lib.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
const [dir, ...patients] = pos;
const base = opt('--base', path.join(__dirname, '..', 'reference/sepsis/out'));
const mimic = opt('--mimic', path.join(__dirname, '..', 'reference/mimic_code/out'));

function csv(f) {
  const lines = fs.readFileSync(f, 'utf8').trim().split('\n');
  const split = l => { const o = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o; };
  const h = split(lines[0]);
  return lines.slice(1).map(l => { const v = split(l); return Object.fromEntries(h.map((k, i) => [k, v[i]])); });
}
const mSep = new Map(csv(path.join(mimic, 'sepsis_by_hadm.csv')).map(r => [r.patient, r]));
const mAki = new Map(csv(path.join(mimic, 'max_stage_by_hadm.csv')).map(r => [r.patient, r]));
const bStay = csv(path.join(base, 'sepsis_by_stay.csv'));
const bSus = new Map(csv(path.join(base, 'suspicion.csv')).map(r => [r.antibiotic, r]));

// hourly SOFA of mimic-code: max of daily SOFA and sum of component maxima in the window −48 / +24 h from suspicion
const sofaRows = csv(path.join(mimic, 'sofa.csv'));
const COMP = ['respiration', 'coagulation', 'liver', 'cardiovascular', 'cns', 'renal'].map(k => k + '_24hours');
function sofaWindow(stay, sus) {
  const ts = s => Date.parse(s.replace(' ', 'T') + 'Z'), t0 = ts(sus);
  const w = sofaRows.filter(r => r.stay_id === stay && ts(r.endtime) >= t0 - 48 * 36e5 && ts(r.endtime) <= t0 + 24 * 36e5);
  const mx = k => Math.max(0, ...w.map(r => Number(r[k]) || 0));
  return { max: mx('sofa_24hours'), worst: COMP.reduce((s, k) => s + mx(k), 0) };
}
const t = s => (s ? String(s).replace('T', ' ').slice(0, 16) : '—');
const dh = (a, b) => (a && b ? ((Date.parse(a.replace(' ', 'T') + (a.endsWith('Z') ? '' : 'Z')) - Date.parse(b.replace(' ', 'T') + (b.endsWith('Z') ? '' : 'Z'))) / 36e5) : NaN);
const truthy = v => ['1', 'true', true, 1].includes(v);

const rows = [];
for (const P of patients) {
  const g = load(path.join(dir, P + '.json'));
  const sc = g.of('SepsisCase')[0];
  const m = mSep.get(P) || {};
  const ma = mAki.get(P) || {};
  const bs = bStay.filter(r => r.patient === P);
  const bYes = bs.find(r => r.sepsis3 === '1');
  // model: sepsis
  let model = 'нет', note = [];
  if (sc) {
    const a = g.cur(sc, 'onsetSuspicion');
    // model ΔSOFA — worst components over the window minus baseline; mimic-code sofa_score gives the daily SOFA
    // in the first hour of the window where it is ≥ 2, not the maximum (sepsis3.sql: ORDER BY … endtime)
    const base = ['baseResp', 'baseCoag', 'baseLiver', 'baseCardio', 'baseCns', 'baseRenal'].reduce((s, p) => s + Number(g.cur(a, p) || 0), 0);
    model = `да, начало ${t(g.cur(sc, 'sepsisOnsetAt'))}, ΔSOFA ${g.cur(sc, 'sofaDelta')} (худшие за окно ${g.cur(a, 'sofaWorstTotal')}, исходный ${base})`;
    if (truthy(g.cur(sc, 'dependsOnAssumedBaseline'))) note.push('держится на «исходный 0»');
    if (g.cur(sc, 'renalAlternative')) note.push(`К7: вторая гипотеза ${g.cur(sc, 'renalAlternative')}, без почек ${g.cur(sc, 'sofaDeltaWithoutRenal')}`);
    if (!truthy(g.cur(a, 'inIcu'))) note.push('def:icu_only — антибиотик начала вне ICU');
    const cx = g.cur(a, 'cultureBefore') || g.cur(a, 'cultureAfter');
    if (cx && /T00:00:00/.test(g.cur(cx, 'observedAt') || '')) note.push('cx:date_only — посев только с датой');
    const sm = m.suspected_infection_time;
    const d = dh(g.cur(sc, 'sepsisOnsetAt'), sm);
    if (sm && Math.abs(d) > 0.01) note.push(`начало расходится на ${d.toFixed(1)} ч`);
  } else {
    const na = g.ofModel('Model Antibiotic').filter(a => g.cur(a, 'sepsisStatus') === 'notAssessable' && bSus.get(a) && bSus.get(a).stay_id);
    if (na.length) {
      const a = na[0];
      model = `нет вывода: ${na.length} подозрений в ICU «не оценивается»`;
      note.push(`К6: ${a} ΔSOFA ${g.cur(a, 'sofaDelta')}, не оценены ${g.all(a, 'sofaUnknown').join(', ')} — SQL принимает 0 и говорит «нет»`);
    }
  }
  const sw = m.sepsis3 === '1' ? sofaWindow(m.sepsis_stay_id, m.suspected_infection_time) : null;
  if (sw && sc) {
    const mw = Number(g.cur(g.cur(sc, 'onsetSuspicion'), 'sofaWorstTotal'));
    note.push(`SOFA: худшие компоненты за окно — модель ${mw}, mimic-code ${sw.worst}${mw === sw.worst ? ' (совпадают)' : ''}; mimic-code даёт балл первого часа ≥ 2, максимум за окно ${sw.max}`);
  }
  const sql = m.sepsis3 === '1' ? `да, подозрение ${t(m.suspected_infection_time)}, SOFA ${m.sofa_score} в первый час ≥ 2 (${t(m.sofa_time)}), макс. за окно ${sw.max}` : m.included === '1' ? 'нет' : '— (не включена)';
  const bTxt = bYes ? `да, подозрение ${t(bYes.suspected_infection_time)}` : bs.length ? 'нет' : '— (нет ICU)';
  rows.push([P, 'сепсис', model, bTxt, sql, note.join('; ') || 'совпадает']);
  // AKI
  const ak = g.of('AKICase').map(k => ({ k, on: g.cur(k, 'onsetAt'), st: Number(g.cur(k, 'stage')) })).sort((x, y) => (x.on < y.on ? -1 : 1));
  const mod = ak.length ? `${ak.length} случ., первое ${t(ak[0].on)}, макс. стадия ${Math.max(...ak.map(x => x.st))}` : 'нет';
  const ref = ma.included === '1' ? (Number(ma.max_stage) > 0 ? `стадия ${ma.max_stage}, первое ${t(ma.first_aki_at)}` : 'нет') : '—';
  const an = [];
  if (ak.length && ma.first_aki_at) { const d = dh(ak[0].on, ma.first_aki_at); if (Math.abs(d) > 0.01) an.push(`начало расходится на ${d.toFixed(1)} ч`); }
  if (ak.length && Number(ma.max_stage) !== Math.max(...ak.map(x => x.st))) an.push('стадия различается');
  rows.push([P, 'ОПП', mod, '', ref, an.join('; ') || 'совпадает']);
}
console.log('| Госпитализация | Вывод | Модель | База (соглашения mimic-code) | mimic-code SQL | Пояснение по основаниям модели |');
console.log('| --- | --- | --- | --- | --- | --- |');
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
