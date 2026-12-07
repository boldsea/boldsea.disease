// Script 3 of document 12: Z6 history dependence — locality of change on counterfactual pairs.
// Pair: original history of patient P (validation set stream) and variant P~cfN with 1–3 records changed
// (remove / shift / add; generator/out/counterfactual_variants.json). Inferences are compared only with each other.
//
// Criteria: (1) every difference in live inferences is traced by Cause to the changed record;
// (2) where an inference changed, a change of the grounds relation is visible (or the record itself changed).
//
//   node eval/counterfactual.cjs <original exports> <variant exports> <counterfactual_variants.json> [--profile …]
//
// Model vocabulary (grounds relations, decisive inferences, transition, record fields) — from the profile, default eval/profiles/aki.cjs.
'use strict';
const fs = require('fs');
const path = require('path');
const { load, closure, tally, profileFromArgs } = require('./lib.cjs');

const { profile: M, rest } = profileFromArgs(process.argv.slice(2));
const [dirA, dirB, variantsFile] = rest;
if (!dirA || !dirB || !variantsFile) { console.error('need original exports, variant exports and the variants file'); process.exit(2); }
const variants = JSON.parse(fs.readFileSync(variantsFile, 'utf8')).variants;

const BASIS = M.basisRelations, SKIP = new Set(M.feedFields), TRANSITION = M.case.transition;

const V = tally(), O = tally(), changedTypes = tally();
const C = { pairs: 0, unchanged: 0, diffs: 0, traced: 0, tracedViaAffected: 0, viaCondition: 0, viaAbsence: 0, decisive: 0, basisVisible: 0 };
// inferences whose grounds are in Condition (class 1 of the Z4 log): profile, conditionGrounded
const COND = new Set(M.conditionGrounded || []);
const DECISIVE = new Set(M.decisive);

const cache = new Map();
const loadC = f => { if (!cache.has(f)) cache.set(f, load(f)); return cache.get(f); };

for (const vr of variants) {
  const P = vr.basePatient, tag = vr.variant; // P0002~cf1
  let a, b;
  try { a = loadC(path.join(dirA, P + '.json')); b = load(path.join(dirB, tag + '.json')); }
  catch (e) { V.inc('нет экспорта пары', tag); continue; }
  C.pairs++;
  const norm = s => (typeof s === 'string' ? s.split(tag).join(P) : s);
  // changed records: in names of the original history (A) and the variant (B)
  const chA = new Set(), chB = new Set();
  for (const c of vr.changes) {
    if (c.op === 'remove') chA.add(c.originalId);
    if (c.op === 'shift') { chA.add(c.originalId); chB.add(c.id); }
    if (c.op === 'add') chB.add(c.id);
  }
  // does the event closure reach the changed record?
  const touches = (g, ch, e) => {
    const cl = closure(g, e.id);
    if (e.base && g.byId.has(e.base)) { cl.add(e.base); for (const x of closure(g, e.base)) cl.add(x); } // nested — via parent
    for (const id of cl) { const x = g.byId.get(id); if (x && (ch.has(x.base) || ch.has(x.id) || ch.has(x.value))) return true; }
    return false;
  };
  // live engine inferences: key "individual | property" (nested transitions — "case | stage=k | property")
  const outputs = (g, ren) => {
    const m = new Map();
    const put = (k, e) => { if (!m.has(k)) m.set(k, []); m.get(k).push(e); };
    for (const [base, props] of g.props) {
      if (base.startsWith('#')) continue;
      for (const [t, evs] of props) {
        if (SKIP.has(t)) continue;
        for (const e of evs) if (!e.deleted && e.actor === 'engine') put(`${ren(base)} | ${t}`, e);
        if (t === TRANSITION) for (const s of evs) for (const [ct, ce] of g.props.get(s.id) || []) for (const e of ce) if (!e.deleted) put(`${ren(base)} | ${TRANSITION}=${s.value} | ${ct}`, e);
      }
    }
    return m;
  };
  const oa = outputs(a, x => x), ob = outputs(b, norm);
  // Properties that on their side depend on the changed record (key "individual | property" in A names).
  // A difference on the side without the changed record (remove — variant, add — original history) is traced
  // if Cause reaches such a property: the change came through it (document 15, K3; for AKI there were no such
  // differences — transition values there are stages, not times).
  const affected = (g, ch, ren) => {
    const out = new Set();
    for (const e of g.events) if (e.actor === 'engine' && e.base && !SKIP.has(e.type) && touches(g, ch, e)) out.add(`${ren(e.base)}|${e.type}`);
    return out;
  };
  let affA = null, affB = null;
  const viaAffected = (g, e, aff, ren) => {
    const cl = closure(g, e.id);
    if (e.base && g.byId.has(e.base)) { cl.add(e.base); for (const x of closure(g, e.base)) cl.add(x); }
    for (const id of cl) { const x = g.byId.get(id); if (x && x.actor === 'engine' && aff.has(`${ren(x.base)}|${x.type}`)) return true; }
    return false;
  };
  const keys = new Set([...oa.keys(), ...ob.keys()]);
  let pairDiffs = 0;
  for (const k of keys) {
    const ea = oa.get(k) || [], eb = ob.get(k) || [];
    const va = ea.map(e => norm(e.value)).sort().join('|'), vb = eb.map(e => norm(e.value)).sort().join('|');
    if (va === vb) continue;
    const [ind, ...rest] = k.split(' | ');
    const type = rest[rest.length - 1];
    // an observation missing from one of the histories (removed or added) is the change itself, not a consequence
    if (chA.has(ind) || chB.has(tag && ind.split(P).join(tag)) || [...chB].some(id => norm(id) === ind && !chA.has(ind))) continue;
    pairDiffs++; C.diffs++;
    changedTypes.inc(type);
    let traced = ea.some(e => touches(a, chA, e)) || eb.some(e => touches(b, chB, e));
    if (!traced) {
      if (!affA) { affA = affected(a, chA, x => x); affB = affected(b, chB, norm); }
      traced = eb.some(e => viaAffected(b, e, affA, norm)) || ea.some(e => viaAffected(a, e, affB, x => x));
      if (traced) C.tracedViaAffected++;
    }
    if (traced) C.traced++;
    else if (COND.has(type)) { C.viaCondition++; O.inc(`различие через основание в Condition (класс 1 журнала З4): ${type}`, `${tag}:${ind}`); }
    else {
      const emptyCause = [...ea, ...eb].some(e => !e.cause.length);
      if (emptyCause) { C.viaAbsence++; O.inc(`различие через вывод из отсутствия (пустой Cause), не прослеживается: ${type}`, `${tag}:${ind}`); }
      else V.inc(`различие не прослеживается до изменённой записи: ${type}`, `${tag}:${ind}`);
    }
    // grounds change is visible: for a pick from a series and for a stage — the grounds relation changed, or the chosen observation
    // was itself changed by the variant, or the number of values in the window changed (profile windowCounts)
    if (DECISIVE.has(type)) {
      const indB = ind.split(P).join(tag);
      const chN = new Set([...chA, ...[...chB].map(norm)]);
      const relChanged = (i, iB) => BASIS.some(r => {
        const x = a.all(i, r), y = b.all(iB, r).map(norm);
        return x.sort().join('|') !== y.sort().join('|') || [...x, ...y].some(t => chN.has(t));
      });
      // grounds change is visible on the individual itself or on the individual it points to via a grounds relation
      // (sepsis onset — via onsetSuspicion on the antibiotic whose pair culture changed)
      const via = BASIS.flatMap(r => a.all(ind, r)).filter(x => typeof x === 'string');
      const visible = relChanged(ind, indB) || via.some(x => relChanged(x, x.split(P).join(tag)))
        || M.windowCounts.some(t => a.cur(ind, t) !== b.cur(indB, t)) || chN.has(ind);
      C.decisive++;
      if (visible) C.basisVisible++;
      else O.inc(`решающий вывод изменился без видимой смены основания: ${type}`, `${tag}:${ind}`);
    }
  }
  if (!pairDiffs) { C.unchanged++; O.inc(`вариант не изменил ни одного вывода: ${vr.kind}`, tag); }
}

console.log(`пар ${C.pairs}; без изменений выводов ${C.unchanged}; различий ${C.diffs}: прослеживаются до изменённой записи ${C.traced} (из них через свойство, зависящее от неё на другой стороне, ${C.tracedViaAffected}), через основание в Condition ${C.viaCondition}, через вывод из отсутствия ${C.viaAbsence}; решающих выводов (стадия, исходный уровень, минимум, начало) изменилось ${C.decisive}, из них с видимой сменой основания ${C.basisVisible}`);
changedTypes.print('\n=== изменившиеся свойства (число различий) ===');
V.print('\n=== нарушения ===');
O.print('\n=== наблюдения для разбора ===');
process.exit(V.size ? 1 : 0);
