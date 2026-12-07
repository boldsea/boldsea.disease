#!/usr/bin/env node
// Stream with permuted arrival order (document 21, Sec. 4; document 22, T1).
// Facts do not change: same records and same field values, availableAt included. Only the feed moment changes —
// the arriveAt field, read by the replayer (replayer/replay.cjs) and not part of the package.
//
//   node eval/permute.cjs <stream.jsonl> <out.jsonl> --mode delay:24 | uniform  [--seed N]
//
// delay:H  — arriveAt = availableAt + U(0, H h): neighbouring records swap, delays up to a day;
// uniform  — arriveAt = U(availableAt, end): a record arrives at any moment before the end of the patient's data —
//            strong permutation, including pre-admission history arriving mid-admission.
// Constraints: arriveAt ≥ availableAt (no feed before availability); arriveAt ≤ max(discharge, last availability) —
// end of run and final clock are the same as without permutation (with the replayer's --exact-end); a record update
// (repeated id) arrives no earlier than its first version.
'use strict';
const fs = require('fs');

const argv = process.argv.slice(2);
const [src, dst] = argv;
let mode = null, seed = 1;
for (let i = 2; i < argv.length; i++) {
  if (argv[i] === '--mode') mode = argv[++i];
  else if (argv[i] === '--seed') seed = +argv[++i];
}
if (!src || !dst || !mode || !(mode === 'uniform' || /^delay:\d+(\.\d+)?$/.test(mode))) {
  console.error('usage: permute.cjs <stream> <out> --mode delay:H|uniform [--seed N]'); process.exit(2);
}

// mulberry32 — deterministic seeded PRNG
let st = seed >>> 0;
const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const ms = x => Date.parse(x);
const iso = t => new Date(t).toISOString();
const recs = fs.readFileSync(src, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const byPid = new Map();
for (const r of recs) { if (!byPid.has(r.patient)) byPid.set(r.patient, []); byPid.get(r.patient).push(r); }

const H = mode === 'uniform' ? null : +mode.slice(6) * 3600e3;
let moved = 0, inverted = 0, total = 0;
for (const list of byPid.values()) {
  const pat = list.find(r => r.model === 'Model Patient');
  const obs = list.filter(r => r.model !== 'Model Patient');
  if (!obs.length) continue;
  const cap = Math.max(pat && pat.dischargedAt ? ms(pat.dischargedAt) : -Infinity, ...obs.map(r => ms(r.availableAt)));
  const last = new Map();   // id → arriveAt of the previous version
  for (const r of obs) {
    const a = ms(r.availableAt);
    let t = H === null ? a + rnd() * (cap - a) : Math.min(a + rnd() * H, cap);
    t = Math.max(Math.floor(t), a);
    if (last.has(r.id)) t = Math.max(t, last.get(r.id));
    last.set(r.id, t);
    r.arriveAt = iso(t);
    if (t !== a) moved++;
  }
  // pairs of records that arrived in a different order than by availability (measure of permutation)
  const xs = obs.map(r => [ms(r.availableAt), ms(r.arriveAt)]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  total += xs.length * (xs.length - 1) / 2;
  // inversions by arriveAt among records sorted by availableAt — via merge sort
  const arr = xs.map(p => p[1]);
  const sortCount = a => {
    if (a.length < 2) return [a, 0];
    const m = a.length >> 1, [l, x] = sortCount(a.slice(0, m)), [r, y] = sortCount(a.slice(m));
    const out = []; let i = 0, j = 0, c = x + y;
    while (i < l.length && j < r.length) { if (l[i] <= r[j]) out.push(l[i++]); else { out.push(r[j++]); c += l.length - i; } }
    return [out.concat(l.slice(i), r.slice(j)), c];
  };
  inverted += sortCount(arr)[1];
}
fs.writeFileSync(dst, recs.map(r => JSON.stringify(r)).join('\n') + '\n');
console.log(`${mode}, зерно ${seed}: пациентов ${byPid.size}, записей ${recs.length}, сдвинуто ${moved}; ` +
  `пар в другом порядке ${inverted} из ${total} (${(100 * inverted / Math.max(total, 1)).toFixed(1)} %)`);
