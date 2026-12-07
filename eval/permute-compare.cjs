#!/usr/bin/env node
// Comparison of a run with permuted arrival order against the normal one (document 21, Sec. 4; document 22, T1).
//
//   node eval/permute-compare.cjs <export without permutation> <export with permutation> [--json <file>] [--ignore-models "Model A,…"]
//
// Keys — as in bench/state.cjs, but the result per key is the set of live (not deleted) values, not the latest:
// for multiple relations (creatinineEvidence …) and for the key "concept | Individual" the latest written depends
// on the order, the set does not. Properties fall into two groups:
//   acts     — the moment the model recognized or declared something: order-dependent by design (Ye9.2);
//   current  — everything else: with the same set of facts and the same final clock they must match.
// The birth act (caseLabel, openCase, sepsisLabel, openSepsis) is written on the observation that triggered the birth,
// so with permutation it may land on another observation; this is also an act.
// Exit code 1 — mismatches in current properties.
'use strict';
const fs = require('fs');
const path = require('path');
const { patients } = require('../bench/state.cjs');

// result per key "individual | property" — sorted set of live values
function liveState(x, ignoreModels) {
  const byId = new Map(x.events.map(e => [e.id, e]));
  const appCommits = new Set(x.commits.filter(c => c.label === 'app' || c.label === 'init').map(c => c.index));
  const memo = new Map();
  const key = e => {
    if (memo.has(e.id)) return memo.get(e.id);
    let k;
    if (typeof e.base === 'string' && e.base.startsWith('#') && byId.has(e.base)) { const p = byId.get(e.base); k = `${key(p)}=${p.value} | ${e.type}`; }
    else k = `${e.base} | ${e.type}`;
    memo.set(e.id, k); return k;
  };
  const live = new Map();
  for (const e of x.events) {
    if (e.commit === null || appCommits.has(e.commit)) continue;
    if (e.base === 'Sim Clock' || ignoreModels.has(e.model)) continue;
    const k = key(e);
    if (k.startsWith('Sim Clock')) continue;
    if (!live.has(k)) live.set(k, []);
    if (!e.deleted) live.get(k).push(JSON.stringify(e.value));
  }
  const final = new Map();
  for (const [k, v] of live) if (v.length) final.set(k, [...new Set(v)].sort().join(' ; '));
  return { final };
}

const ACTS = new Set(['recognizedAt', 'recognitionDelay', 'suspicionRecognizedAt', 'sepsisRecognizedAt', 'sepsisRecognitionDelay',
  'saAkiRecognizedAt', 'saAkiRecognitionDelay', 'resolvedAtAct', 'resolvedAtActUnsupported',
  'caseLabel', 'openCase', 'sepsisLabel', 'openSepsis', 'error']);

const argv = process.argv.slice(2);
const dirs = [], ignoreModels = new Set();
let jsonOut = null, rel = 1e-9;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--json') jsonOut = argv[++i];
  else if (argv[i] === '--rel') rel = +argv[++i];
  else if (argv[i] === '--ignore-models') argv[++i].split(',').filter(Boolean).forEach(x => ignoreModels.add(x.trim()));
  else dirs.push(argv[i]);
}
if (dirs.length !== 2) { console.error('need two export dirs'); process.exit(2); }
const [A, B] = dirs;

// The key's property is the last segment; an act if it or any ancestor along the path is an act
// (nested property of an act, e.g. "… | resolvedAtAct=… | …").
const segs = k => k.split(' | ').slice(1).map(s => s.split('=')[0]);
const isAct = k => segs(k).some(s => ACTS.has(s));
const prop = k => segs(k).slice(-1)[0];

// numbers equal within rel: a floating-point sum depends on the order of terms (Ye6, tolerance accepted)
const closeNum = (a, b) => {
  if (a === undefined || b === undefined) return false;
  const num = v => { const x = JSON.parse(v); const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN; return n; };
  const xa = a.split(' ; ').map(num), xb = b.split(' ; ').map(num);
  return xa.length === xb.length && xa.every((x, i) => Number.isFinite(x) && Number.isFinite(xb[i]) &&
    Math.abs(x - xb[i]) <= rel * Math.max(Math.abs(x), Math.abs(xb[i]), 1e-12));
};
const pa = new Set(patients(A)), pb = new Set(patients(B));
const common = [...pa].filter(p => pb.has(p)).sort();
const res = { a: A, b: B, patients: common.length, onlyA: [...pa].filter(p => !pb.has(p)), onlyB: [...pb].filter(p => !pa.has(p)),
  clockDiffers: [], rejections: [], future: [], current: { patients: [], byProp: {}, examples: [] }, acts: { patients: 0, byProp: {} }, float: { patients: 0, keys: 0, rel },
  keys: { current: 0, acts: 0 } };
const bump = (m, k) => { m[k] = (m[k] || 0) + 1; };
for (const p of common) {
  const fa = path.join(A, p + '.json'), fb = path.join(B, p + '.json');
  const xa = JSON.parse(fs.readFileSync(fa, 'utf8')), xb = JSON.parse(fs.readFileSync(fb, 'utf8'));
  const a = liveState(xa, ignoreModels), b = liveState(xb, ignoreModels);
  const lastClock = x => x.commits.filter(c => c.clock).slice(-1)[0]?.clock;
  if (lastClock(xa) !== lastClock(xb)) res.clockDiffers.push({ patient: p, a: lastClock(xa), b: lastClock(xb) });
  if (xb.rejections.length) res.rejections.push({ patient: p, n: xb.rejections.length });
  if (xb.futureViolations.length) res.future.push({ patient: p, n: xb.futureViolations.length });
  let cur = false, act = false, flt = false;
  for (const k of new Set([...a.final.keys(), ...b.final.keys()])) {
    const va = a.final.get(k), vb = b.final.get(k);
    if (isAct(k)) { res.keys.acts++; if (va !== vb) { act = true; bump(res.acts.byProp, prop(k)); } continue; }
    res.keys.current++;
    if (va === vb) continue;
    if (closeNum(va, vb)) { flt = true; res.float.keys++; continue; }
    cur = true; bump(res.current.byProp, prop(k));
    if (res.current.examples.length < 40) res.current.examples.push({ patient: p, key: k, a: va ?? null, b: vb ?? null });
  }
  if (cur) res.current.patients.push(p);
  if (act) res.acts.patients++;
  if (flt) res.float.patients++;
}
const top = m => Object.entries(m).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', ') || '—';
console.log(`${A} → ${B}: пациентов ${common.length}${res.onlyA.length || res.onlyB.length ? `; состав разный: ${res.onlyA} / ${res.onlyB}` : ''}`);
console.log(`  конечные часы разошлись: ${res.clockDiffers.length}; отклонённых записей: ${res.rejections.length}; подача раньше доступности: ${res.future.length}`);
console.log(`  текущие свойства (ключей ${res.keys.current}): разошлись у пациентов ${res.current.patients.length}${res.current.patients.length ? ' — ' + res.current.patients.join(' ') : ''}`);
console.log(`    по свойствам: ${top(res.current.byProp)}`);
console.log(`  числа в пределах ${rel} (порядок сложения): ключей ${res.float.keys} у пациентов ${res.float.patients}`);
console.log(`  акты (ключей ${res.keys.acts}): разошлись у пациентов ${res.acts.patients}; по свойствам: ${top(res.acts.byProp)}`);
for (const e of res.current.examples.slice(0, 15)) console.log(`    ${e.patient}  ${e.key}:  ${e.a} → ${e.b}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(res, null, 1) + '\n');
process.exit(res.current.patients.length || res.onlyA.length || res.onlyB.length || res.clockDiffers.length ? 1 : 0);
