#!/usr/bin/env node
// K4 of document 14: as-of-t view "what was known at moment t" from a single run, without recomputation.
//
// View of the full run at t — events written in commits with clock ≤ t; live — not yet revoked by t
// (deletedAt — the revocation commit, replayer export). Reference — a run of the stream cut by availability ≤ t
// (replay.cjs --cuts): its final state. Event ids are deterministic, comparison is by id.
//
//   node eval/slice.cjs cuts  <full run exports> <cuts.json> [--patients 20] [--per 10] [--seed 1] [--max-ms 30000]
//   node eval/slice.cjs check <full run exports> <cut run exports> <cuts.json> [--json out.json]
//
// cuts: patients with a SepsisCase case (full run time ≤ max-ms), t — uniform in [admission, discharge + tail].
'use strict';
const fs = require('fs');
const path = require('path');
const { load, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const [mode, dirFull] = argv;

// deterministic PRNG (mulberry32)
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

if (mode === 'cuts') {
  const out = argv[2];
  const nP = +opt('--patients', 20), per = +opt('--per', 10), seed = +opt('--seed', 1), maxMs = +opt('--max-ms', 30000);
  const man = JSON.parse(fs.readFileSync(path.join(dirFull, 'manifest.json'), 'utf8'));
  const R = rng(seed);
  const cand = [];
  for (const p of man.patients) {
    if (p.ms > maxMs) continue;
    const g = load(path.join(dirFull, p.patient + '.json'));
    if (!g.of('SepsisCase').length) continue;
    cand.push({ P: p.patient, adm: Date.parse(g.cur(p.patient, 'admittedAt')),
      end: Date.parse(g.cur(p.patient, 'dischargedAt')) + man.tailSeconds * 1000 });
  }
  cand.sort((a, b) => (a.P < b.P ? -1 : 1));
  const pick = [];
  while (pick.length < nP && cand.length) pick.push(cand.splice(Math.floor(R() * cand.length), 1)[0]);
  const cuts = [];
  for (const c of pick.sort((a, b) => (a.P < b.P ? -1 : 1)))
    for (let k = 1; k <= per; k++) cuts.push({ name: `${c.P}@${k}`, patient: c.P, until: new Date(Math.floor(c.adm + R() * (c.end - c.adm))).toISOString() });
  fs.writeFileSync(out, JSON.stringify(cuts, null, 1));
  console.log(`кандидатов ${cand.length + pick.length}, выбрано ${pick.length}, срезов ${cuts.length} → ${out}`);
  process.exit(0);
}

if (mode !== 'check') { console.error('mode: cuts | check'); process.exit(2); }
const [, , dirCut, cutsFile] = argv;
const jsonOut = opt('--json', null);
const cuts = JSON.parse(fs.readFileSync(cutsFile, 'utf8'));

const V = tally(), O = tally();
const S = { cuts: 0, events: 0, live: 0, engineLive: 0, diffs: 0, cutsWithDiff: 0,
  sepsisAtT: { none: 0, suspected: 0, met: 0 }, revisedAfterT: 0 };
const fullCache = new Map();
for (const c of cuts) {
  let A = fullCache.get(c.patient);
  if (!A) { A = JSON.parse(fs.readFileSync(path.join(dirFull, c.patient + '.json'), 'utf8')); fullCache.clear(); fullCache.set(c.patient, A); }
  const fCut = path.join(dirCut, c.name + '.json');
  if (!fs.existsSync(fCut)) { V.inc('нет экспорта обрезанного прогона', c.name); continue; }
  const B = JSON.parse(fs.readFileSync(fCut, 'utf8'));
  if (A.events.some(e => e.commit !== null && e.deleted && e.deletedAt === null)) { V.inc('в полном прогоне нет deletedAt (старый экспорт)', c.patient); continue; }
  S.cuts++;
  const t = Date.parse(c.until);
  const clockOf = A.commits.map(x => (x.clock === null ? -Infinity : Date.parse(x.clock)));
  const at = i => (i === null ? -Infinity : clockOf[i]);
  // view of the full run
  const written = new Map(), liveA = new Set();
  for (const e of A.events) {
    if (e.commit !== null && at(e.commit) > t) continue;
    written.set(e.id, e);
    if (!(e.deletedAt !== null && at(e.deletedAt) <= t) && !(e.commit === null && e.deleted)) liveA.add(e.id);
  }
  const allB = new Map(B.events.map(e => [e.id, e]));
  const liveB = new Set(B.events.filter(e => !e.deleted).map(e => e.id));
  let d = 0;
  const show = e => `${c.name}: ${e.model}/${e.type}=${String(e.value).slice(0, 30)}`;
  for (const [id, e] of written) if (!allB.has(id)) { d++; V.inc(`записано к t в полном, нет в обрезанном: ${e.type}`, show(e)); }
  for (const [id, e] of allB) if (!written.has(id)) { d++; V.inc(`есть в обрезанном, в полном записано позже t: ${e.type}`, show(e)); }
  for (const id of liveA) if (allB.has(id) && !liveB.has(id)) { d++; V.inc(`действует к t в полном, отозвано в обрезанном: ${written.get(id).type}`, show(written.get(id))); }
  for (const id of liveB) if (written.has(id) && !liveA.has(id)) { d++; V.inc(`действует в обрезанном, отозвано к t в полном: ${allB.get(id).type}`, show(allB.get(id))); }
  S.events += written.size; S.live += liveA.size;
  S.engineLive += [...liveA].filter(id => written.get(id).actor === 'engine').length;
  S.diffs += d; if (d) S.cutsWithDiff++;
  // what the view shows: sepsis status at t and whether anything decisive was revised after t
  const g = load(fCut);
  const hasCase = g.of('SepsisCase').length > 0;
  const susp = g.ofModel('Model Antibiotic').some(a => g.cur(a, 'suspicionAt') !== undefined);
  S.sepsisAtT[hasCase ? 'met' : susp ? 'suspected' : 'none']++;
  const decisive = new Set(['suspicionAt', 'sepsisStatus', 'sofaDelta', 'sepsisOnsetAt', 'stage', 'onsetAt']);
  const revised = [...liveA].some(id => { const e = written.get(id); return decisive.has(e.type) && e.deletedAt !== null; });
  if (revised) { S.revisedAfterT++; O.inc('решающий вывод, действовавший к t, позже пересмотрен', c.name); }
}
console.log(`срезов ${S.cuts}; событий к t ${S.events}, действующих ${S.live} (выводов движка ${S.engineLive}); различий ${S.diffs} в ${S.cutsWithDiff} срезах`);
console.log(`к t: сепсис ${S.sepsisAtT.met}, только подозрение ${S.sepsisAtT.suspected}, ничего ${S.sepsisAtT.none}; решающий вывод пересмотрен после t — в ${S.revisedAfterT} срезах`);
V.print('\n=== различия ===');
O.print('\n=== наблюдения ===');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary: S, diffs: Object.fromEntries(V.entries()), notes: Object.fromEntries(O.entries()) }, null, 1));
process.exit(V.size ? 1 : 0);
