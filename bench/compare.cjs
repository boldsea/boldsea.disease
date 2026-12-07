#!/usr/bin/env node
// Compares two replayer exports by the final graph state (to check that an optimization does not change inferences).
//
//   node bench/compare.cjs <export A> <export B> [--ignore prop,prop] [--quiet]
//
// Property key — the path "individual | property"; for nested ones — via the parent event ("… | stage=2 | basis").
// final    — the last non-deleted value per key (what the user sees);
// history  — the set of values the property took (intermediate values, revisions);
// events   — number of events per property (where the optimization saved or added work).
// new      — keys where B has values that A did not have (not just drafts that disappeared).
// The clock (Sim Clock) and application definitions are not compared. Exit code 1 — there are final differences.
'use strict';
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const dirs = [], ignore = new Set();
let quiet = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--ignore') argv[++i].split(',').filter(Boolean).forEach(x => ignore.add(x));
  else if (argv[i] === '--quiet') quiet = true;
  else dirs.push(argv[i]);
}
if (dirs.length !== 2) { console.error('two export directories required'); process.exit(2); }

const { state: stateOf, patients } = require('./state.cjs');
const state = file => stateOf(file, ignore);

const A = dirs[0], B = dirs[1];
const pa = new Set(patients(A)), pb = new Set(patients(B));
let finalDiff = 0, histDiff = 0, histNew = 0, onlyA = [...pa].filter(p => !pb.has(p)), onlyB = [...pb].filter(p => !pa.has(p));
const evA = new Map(), evB = new Map();
let wallA = 0, wallB = 0;
const rows = [];
for (const p of [...pa].filter(p => pb.has(p)).sort()) {
  const a = state(path.join(A, p + '.json')), b = state(path.join(B, p + '.json'));
  wallA += a.wallMs; wallB += b.wallMs;
  for (const [k, v] of a.counts) evA.set(k, (evA.get(k) || 0) + v);
  for (const [k, v] of b.counts) evB.set(k, (evB.get(k) || 0) + v);
  const fd = [], hd = [], hn = [];
  for (const k of new Set([...a.final.keys(), ...b.final.keys()])) if (a.final.get(k) !== b.final.get(k)) fd.push(`${k}: ${a.final.get(k) ?? '—'} → ${b.final.get(k) ?? '—'}`);
  for (const k of new Set([...a.hist.keys(), ...b.hist.keys()])) {
    const x = [...(a.hist.get(k) || [])].sort().join(','), y = [...(b.hist.get(k) || [])].sort().join(',');
    if (x !== y && a.final.get(k) === b.final.get(k)) hd.push(`${k}: {${x}} → {${y}}`);
    const extra = [...(b.hist.get(k) || [])].filter(v => !(a.hist.get(k) || new Set()).has(v));
    if (extra.length) hn.push(`${k}: +${extra.join(',')}`);
  }
  finalDiff += fd.length; histDiff += hd.length; histNew += hn.length;
  rows.push({ p, a: a.wallMs, b: b.wallMs, ea: a.events, eb: b.events, fd, hd, hn });
}

console.log('пациент'.padEnd(12), 'A, с'.padStart(8), 'B, с'.padStart(8), 'B/A'.padStart(6), 'событий A'.padStart(10), 'B'.padStart(7), ' final hist');
for (const r of rows) console.log(r.p.padEnd(12), (r.a / 1000).toFixed(1).padStart(8), (r.b / 1000).toFixed(1).padStart(8),
  (r.b / r.a).toFixed(2).padStart(6), String(r.ea).padStart(10), String(r.eb).padStart(7), String(r.fd.length).padStart(6), String(r.hd.length).padStart(4));
console.log('итого'.padEnd(12), (wallA / 1000).toFixed(1).padStart(8), (wallB / 1000).toFixed(1).padStart(8), (wallB / wallA).toFixed(2).padStart(6));
const delta = [...new Set([...evA.keys(), ...evB.keys()])].map(k => [k, (evA.get(k) || 0), (evB.get(k) || 0)]).filter(x => x[1] !== x[2]).sort((x, y) => Math.abs(y[2] - y[1]) - Math.abs(x[2] - x[1]));
if (delta.length) {
  console.log('\nсобытия по свойствам (A → B), где различаются:');
  for (const [k, a, b] of delta.slice(0, 25)) console.log(`  ${k.padEnd(28)} ${String(a).padStart(7)} → ${String(b).padStart(7)}`);
}
if (!quiet) for (const r of rows) {
  if (r.fd.length) { console.log(`\n${r.p}: расхождения final (${r.fd.length})`); r.fd.slice(0, 30).forEach(s => console.log('  ' + s)); }
  if (r.hd.length) { console.log(`\n${r.p}: расхождения history при том же final (${r.hd.length})`); r.hd.slice(0, 10).forEach(s => console.log('  ' + s)); }
  if (r.hn.length) { console.log(`\n${r.p}: новые значения в B (${r.hn.length})`); r.hn.slice(0, 10).forEach(s => console.log('  ' + s)); }
}
if (onlyA.length || onlyB.length) console.log('\nтолько в A:', onlyA.join(' ') || '—', '| только в B:', onlyB.join(' ') || '—');
console.log(`\nрасхождений final: ${finalDiff}; history: ${histDiff}; новых значений: ${histNew}`);
process.exit(finalDiff || onlyA.length || onlyB.length ? 1 : 0);
