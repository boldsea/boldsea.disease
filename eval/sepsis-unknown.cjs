#!/usr/bin/env node
// K6 and K7 of document 14 on exports of the AKI + sepsis run.
//
//   node eval/sepsis-unknown.cjs <exports> [--base reference/sepsis/out] [--json out.json]
//
// K6. Every suspicion and every SOFA component in the window has one of three, each with grounds:
//   value — a score event whose Cause holds a relation to the chosen observation;
//   "not assessable" — the component is in sofaUnknown;
//   baseline score: value — via the base*Observation relation; "assumed 0" — the component is in baselineAssumed
//   (if the window score > 0) or a zero contribution without a mark (window score 0 or not assessable — no assumption needed).
//   Number of sepsis inferences that depend on the "baseline zero" assumption, and of suspicions where mimic-code (base) infers
//   "no" while the model says "not assessable".
// K7. For a case with renalAlternative both hypotheses are live events with grounds (Cause), neither revoked the other:
//   sepsisOnsetAt and renalAlternative are live at the same time; Cause of renalAlternative holds the AKI case (its onsetAt);
//   sepsisWithoutRenal — an inference with grounds.
// Ph10 (document 17). For a case with a renal increase — the choice of explanation renalAttribution:
//   both hypotheses are live events (renalBySepsis, and with "aki" also renalAlternative);
//   Cause of the choice holds the infection hypothesis and, if any, an AKI ongoing at the window start or an AKI that ended before it;
//   the choice matches the time order recomputed here from final onsetAt and resolvedAt of AKI cases;
//   increase under the chosen explanation — without kidneys with "aki", full with "sepsis".
'use strict';
const fs = require('fs');
const path = require('path');
const { exportsIn, load, closure, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const base = opt('--base', path.join(__dirname, '..', 'reference/sepsis/out'));
const jsonOut = opt('--json', null);

const COMP = [
  { name: 'respiration', score: 'sofaResp', rels: ['worstGas'], base: 'baseResp', baseRels: ['baseGasObservation'] },
  { name: 'coagulation', score: 'sofaCoag', rels: ['worstPlatelets'], base: 'baseCoag', baseRels: ['baseCoagObservation'] },
  { name: 'liver', score: 'sofaLiver', rels: ['worstBilirubin'], base: 'baseLiver', baseRels: ['baseLiverObservation'] },
  { name: 'cardiovascular', score: 'sofaCardio', rels: ['worstVasopressor', 'worstMap'], base: 'baseCardio', baseRels: ['baseMapObservation'] },
  { name: 'cns', score: 'sofaCns', rels: ['worstGcs'], base: 'baseCns', baseRels: ['baseGcsObservation'] },
  { name: 'renal', score: 'sofaRenal', rels: ['worstCreatinine', 'worstUrine'], base: 'baseRenal', baseRels: ['baseCreatinineObservation'] },
];

// base (mimic-code conventions): inference by antibiotic where there is a stay
const csvRows = f => fs.readFileSync(f, 'utf8').trim().split('\n').slice(1).map(l => l.split(','));
const baseByAbx = new Map();
{
  const [h] = fs.readFileSync(path.join(base, 'suspicion.csv'), 'utf8').split('\n', 1);
  const cols = h.split(',');
  for (const r of csvRows(path.join(base, 'suspicion.csv'))) baseByAbx.set(r[cols.indexOf('antibiotic')], { stay: r[cols.indexOf('stay_id')] });
}
const baseSepsisStays = new Set();
{
  const f = path.join(base, 'sepsis_by_stay.csv');
  const [h] = fs.readFileSync(f, 'utf8').split('\n', 1);
  const cols = h.split(',');
  for (const r of csvRows(f)) if (r[cols.indexOf('sepsis3')] === '1') baseSepsisStays.add(r[cols.indexOf('stay_id')]);
}

const truthy = v => ['1', 'true', true, 1].includes(v);
const V = tally(), O = tally();
const S = { suspicions: 0, components: 0, value: 0, notAssessable: 0, baseMeasured: 0, baseAssumed: 0, baseNotNeeded: 0,
  status: {}, staleBasis: 0, cases: 0, dependsOnAssumed: 0, notAssessableWhereBaseNo: 0, notAssessableIcu: 0,
  k7cases: 0, k7bothLive: 0, k7groundedAki: 0, k7withoutRenal: { true: 0, false: 0, undefined: 0 }, k7renalRise: 0,
  f10cases: 0, f10: {}, f10bothLive: 0, f10rejected: 0, f10restsOnKidney: 0 };

for (const file of exportsIn(dir)) {
  const g = load(file);
  const P = g.patient;
  // grounds: Cause holds a live relation event; 'stale' — only an earlier (replaced) relation event:
  // the choice changed but the score did not — class 3 of the Z4 log (Ye2), not a K6 violation
  const basisOf = (ev, rels, base_) => {
    if (rels.some(rel => g.live(base_, rel).some(r => ev.cause.includes(r.id)))) return 'live';
    if (rels.some(rel => g.hist(base_, rel).some(r => ev.cause.includes(r.id)))) return 'stale';
    return 'none';
  };
  const check = (ev, rels, what, where) => {
    const b = basisOf(ev, rels, a_);
    if (b === 'stale') { S.staleBasis++; O.inc(`К6 ${what}: в Cause прежнее отношение (класс 3 журнала З4)`, where); }
    else if (b === 'none') V.inc(`К6 ${what}: нет отношения-основания в Cause`, where);
  };
  let a_;
  for (const a of g.ofModel('Model Antibiotic')) {
    if (g.cur(a, 'suspicionAt') === undefined) continue;
    S.suspicions++;
    a_ = a;
    const where = `${P}:${a}`;
    const unknown = new Set(g.all(a, 'sofaUnknown')), assumed = new Set(g.all(a, 'baselineAssumed'));
    const st = String(g.cur(a, 'sepsisStatus'));
    S.status[st] = (S.status[st] || 0) + 1;
    for (const c of COMP) {
      S.components++;
      const ev = g.live(a, c.score).pop();
      if (ev) {
        S.value++;
        if (unknown.has(c.name)) V.inc(`К6 компонент со значением помечен «не оценивается»: ${c.name}`, where);
        check(ev, c.rels, `балл ${c.name}`, where);
      } else {
        S.notAssessable++;
        if (!unknown.has(c.name)) V.inc(`К6 компонент без значения не помечен «не оценивается»: ${c.name}`, where);
      }
      const bev = g.live(a, c.base).pop();
      if (bev) {
        S.baseMeasured++;
        check(bev, c.baseRels, `исходный балл ${c.name}`, where);
        if (assumed.has(c.name)) V.inc(`К6 измеренный исходный балл помечен «принят за 0»: ${c.name}`, where);
      } else if (ev && Number(ev.value) > 0) {
        S.baseAssumed++;
        if (!assumed.has(c.name)) V.inc(`К6 исходный балл не измерен, допущение «0» не помечено: ${c.name}`, where);
      } else S.baseNotNeeded++;
    }
    if (st === 'notAssessable') {
      const b = baseByAbx.get(a);
      if (b && b.stay) { S.notAssessableIcu++; if (!baseSepsisStays.has(b.stay)) S.notAssessableWhereBaseNo++; }
    }
  }
  for (const c of g.of('SepsisCase')) {
    S.cases++;
    const dep = g.cur(c, 'dependsOnAssumedBaseline');
    if (truthy(dep)) S.dependsOnAssumed++;
    const ra = g.live(c, 'renalAlternative').pop();
    if (!ra) continue;
    S.k7cases++;
    const where = `${P}:${c}`;
    const on = g.live(c, 'sepsisOnsetAt').pop();
    if (on && ra) S.k7bothLive++; else V.inc('К7 гипотеза инфекции не действует рядом со второй', where);
    if (!ra.cause.length) V.inc('К7 renalAlternative без основания', where);
    // grounds of the second hypothesis reach the AKI case (its onsetAt)
    const cl = closure(g, ra.id);
    const reachesAki = [...cl].some(id => { const e = g.byId.get(id); return e && e.base === ra.value && e.type === 'onsetAt'; });
    if (reachesAki) S.k7groundedAki++; else V.inc('К7 Cause renalAlternative не доходит до onsetAt случая ОПП', where);
    const wr = g.live(c, 'sepsisWithoutRenal').pop();
    S.k7withoutRenal[wr ? String(truthy(wr.value)) : 'undefined']++;
    if (wr && !wr.cause.length) V.inc('К7 sepsisWithoutRenal без основания', where);
    const a = g.cur(c, 'onsetSuspicion');
    if (Number(g.cur(a, 'renalDelta') || 0) > 0) S.k7renalRise++;
    // neither hypothesis revoked the other: no revoked hypothesis events
    for (const t of ['sepsisOnsetAt', 'renalAlternative']) if (g.hist(c, t).some(e => e.deleted)) O.inc(`К7 ${t} пересматривался`, where);
    O.inc(`К7 случай: прирост почек ${g.cur(a, 'renalDelta')}, без почек ${g.cur(c, 'sofaDeltaWithoutRenal')}, sepsisWithoutRenal ${wr ? wr.value : '—'}`, where);
  }
  // Ph10
  for (const c of g.of('SepsisCase')) {
    const where = `${P}:${c}`;
    const a = g.cur(c, 'onsetSuspicion');
    const rd = Number(g.cur(a, 'renalDelta') || 0);
    const at = g.live(c, 'renalAttribution').pop();
    if (rd <= 0) { if (at) V.inc('Ф10 выбор объяснения без почечного прироста', where); continue; }
    S.f10cases++;
    if (!at) { V.inc('Ф10 почечный прирост без выбора объяснения', where); continue; }
    S.f10[at.value] = (S.f10[at.value] || 0) + 1;
    const ws = Date.parse(g.cur(a, 'sofaWindowStart'));
    const ongoing = g.of('AKICase').some(k => Date.parse(g.cur(k, 'onsetAt')) < ws && (g.cur(k, 'resolvedAt') === undefined || Date.parse(g.cur(k, 'resolvedAt')) >= ws));
    const ended = g.of('AKICase').some(k => Date.parse(g.cur(k, 'onsetAt')) < ws && Date.parse(g.cur(k, 'resolvedAt')) < ws);
    if (at.value !== (ongoing ? 'aki' : 'sepsis')) V.inc('Ф10 выбор не совпал с порядком во времени', where);
    const types = new Set(at.cause.map(id => (g.byId.get(id) || {}).type));
    const bySepsis = g.live(c, 'renalBySepsis').pop();
    if (!bySepsis || !types.has('renalBySepsis')) V.inc('Ф10 гипотеза инфекции не в Cause выбора', where);
    if (ongoing) {
      if (!g.live(c, 'renalAlternative').length) V.inc('Ф10 «aki» без действующей гипотезы ОПП', where);
      if (!types.has('renalAlternative')) V.inc('Ф10 гипотеза ОПП не в Cause выбора', where);
      S.f10bothLive += bySepsis && g.live(c, 'renalAlternative').length ? 1 : 0;
    } else if (ended) {
      S.f10rejected++;
      if (!types.has('renalAlternativeEnded')) V.inc('Ф10 закончившееся ОПП не в Cause выбора «sepsis»', where);
    }
    const exp = at.value === 'aki' ? g.cur(c, 'sofaDeltaWithoutRenal') : g.cur(c, 'sofaDelta');
    if (String(g.cur(c, 'sofaDeltaAttributed')) !== String(exp)) V.inc('Ф10 прирост при выбранном объяснении не тот', where);
    const under = String(g.cur(c, 'sepsisUnderAttribution'));
    if (under === '0' || under === 'false') { S.f10restsOnKidney++; O.inc('Ф10 сепсис держится только на почках, объяснённых ОПП', where); }
    if (g.hist(c, 'renalAttribution').length > 1) O.inc('Ф10 выбор пересматривался', where);
    O.inc(`Ф10 выбор: ${at.value}${ended && !ongoing ? ' (ОПП закончилось до окна)' : ''}`, where);
  }
}
console.log(`К6: подозрений ${S.suspicions}, компонентов ${S.components}: со значением ${S.value}, не оценивается ${S.notAssessable}; исходный балл измерен ${S.baseMeasured}, принят за 0 (помечено) ${S.baseAssumed}, не нужен ${S.baseNotNeeded}; основание — прежнее отношение (класс 3) ${S.staleBasis}`);
console.log(`К6: статусы ${JSON.stringify(S.status)}; случаев ${S.cases}, из них держатся на «исходный 0» ${S.dependsOnAssumed}; «не оценивается» в ICU ${S.notAssessableIcu}, из них база (mimic-code) говорит «нет» ${S.notAssessableWhereBaseNo}`);
console.log(`Ф10: случаев с почечным приростом ${S.f10cases}; выбор ${JSON.stringify(S.f10)}; обе гипотезы действуют при «aki» ${S.f10bothLive}; «sepsis» при закончившемся до окна ОПП ${S.f10rejected}; сепсис держится только на почках, объяснённых ОПП, ${S.f10restsOnKidney}`);
console.log(`К7: случаев с renalAlternative ${S.k7cases}; обе гипотезы действуют ${S.k7bothLive}; основание доходит до случая ОПП ${S.k7groundedAki}; почечный прирост > 0 у ${S.k7renalRise}; sepsisWithoutRenal ${JSON.stringify(S.k7withoutRenal)}`);
V.print('\n=== нарушения ===');
O.print('\n=== наблюдения ===');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary: S, violations: Object.fromEntries(V.entries()), notes: Object.fromEntries(O.entries()) }, null, 1));
process.exit(V.size ? 1 : 0);
