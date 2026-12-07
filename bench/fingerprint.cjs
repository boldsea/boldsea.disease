#!/usr/bin/env node
// Export fingerprints for regression checks without storing the exports themselves (document 13, D2).
// Keys and values are the same as in compare.cjs (bench/state.cjs): final state (final) and value history (history).
//
//   node bench/fingerprint.cjs make  <file.json> <set>=<export dir> [<set>=<dir> …] [--label …]
//   node bench/fingerprint.cjs check <file.json> <set>=<export dir> [<set>=<dir> …] [--ignore prop,prop]
//                                  [--ignore-models "Model A,Model B"]   — without events of neighbouring models (plurality)
//
// The fingerprint holds per set: final/history hashes per patient and per property (property type — over all patients
// of the set), number of events. check shows which patients and properties differ; details — compare.cjs
// on local exports. check exit code: 1 — final differences or a different set of patients.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { state, patients } = require('./state.cjs');

const argv = process.argv.slice(2);
const [mode, file] = argv;
const sets = [], ignore = new Set(), ignoreModels = new Set();
let label = '';
for (let i = 2; i < argv.length; i++) {
  if (argv[i] === '--ignore') argv[++i].split(',').filter(Boolean).forEach(x => ignore.add(x));
  else if (argv[i] === '--label') label = argv[++i];
  else if (argv[i] === '--ignore-models') argv[++i].split(',').filter(Boolean).forEach(x => ignoreModels.add(x.trim()));
  else { const j = argv[i].indexOf('='); sets.push([argv[i].slice(0, j), argv[i].slice(j + 1)]); }
}
if (!['make', 'check'].includes(mode) || !file || !sets.length || sets.some(([s, d]) => !s || !d)) {
  console.error('usage: fingerprint.cjs make|check <file.json> <set>=<dir> …'); process.exit(2);
}

const h = () => crypto.createHash('sha256');
const short = x => x.digest('hex').slice(0, 16);

function fingerprintSet(dir) {
  const per = {}, byType = new Map(), meta = {};
  for (const p of patients(dir).sort()) {
    const s = state(path.join(dir, p + '.json'), ignore, ignoreModels);
    if (!meta.engineCommit) Object.assign(meta, { engineCommit: s.meta.engineCommit, engineBuiltAt: s.meta.engineBuiltAt,
      modelSha: s.meta.modelSha, initSha: s.meta.initSha, oracle: s.meta.oracle, stream: s.meta.stream });
    const hf = h(), hh = h();
    for (const k of [...s.hist.keys()].sort()) {
      const f = `${k}\u0000${s.final.get(k) ?? ''}\n`, hs = `${k}\u0000${[...s.hist.get(k)].sort().join('\u0001')}\n`;
      hf.update(f); hh.update(hs);
      const t = s.types.get(k);
      if (!byType.has(t)) byType.set(t, { f: h(), h: h(), keys: 0 });
      const b = byType.get(t);
      b.f.update(p + '\u0000' + f); b.h.update(p + '\u0000' + hs); b.keys++;
    }
    // model events (without application definitions and the clock): the number of engine events changes with its system definitions
    per[p] = { final: short(hf), history: short(hh), keys: s.hist.size, events: [...s.counts.values()].reduce((a, b) => a + b, 0) };
  }
  const props = {};
  for (const t of [...byType.keys()].sort()) { const b = byType.get(t); props[t] = { final: short(b.f), history: short(b.h), keys: b.keys }; }
  return { ...meta, patients: per, properties: props };
}

const cur = {};
for (const [s, d] of sets) cur[s] = fingerprintSet(d);

if (mode === 'make') {
  const out = { label, createdAt: new Date().toISOString(), ignore: [...ignore], sets: cur };
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  for (const [s, x] of Object.entries(cur)) console.log(`${s}: пациентов ${Object.keys(x.patients).length}, свойств ${Object.keys(x.properties).length}; движок ${x.engineCommit}, модель ${x.modelSha}`);
  process.exit(0);
}

const ref = JSON.parse(fs.readFileSync(file, 'utf8'));
let bad = 0;
for (const [s, x] of Object.entries(cur)) {
  const r = ref.sets[s];
  if (!r) { console.log(`${s}: нет в отпечатке ${file}`); bad++; continue; }
  console.log(`=== ${s}: ${ref.label || file} (движок ${r.engineCommit}, модель ${r.modelSha}) → движок ${x.engineCommit}, модель ${x.modelSha}`);
  const pa = Object.keys(r.patients), pb = Object.keys(x.patients);
  const onlyA = pa.filter(p => !x.patients[p]), onlyB = pb.filter(p => !r.patients[p]);
  if (onlyA.length || onlyB.length) { console.log(`  только в отпечатке: ${onlyA.join(' ') || '—'}; только в экспорте: ${onlyB.join(' ') || '—'}`); bad++; }
  const fp = [], hp = [];
  let evA = 0, evB = 0;
  for (const p of pa.filter(p => x.patients[p])) {
    const a = r.patients[p], b = x.patients[p];
    evA += a.events; evB += b.events;
    if (a.final !== b.final) fp.push(p); else if (a.history !== b.history) hp.push(p);
  }
  const ff = [], hh = [];
  for (const t of new Set([...Object.keys(r.properties), ...Object.keys(x.properties)])) {
    const a = r.properties[t] || {}, b = x.properties[t] || {};
    if (a.final !== b.final) ff.push(t); else if (a.history !== b.history) hh.push(t);
  }
  console.log(`  пациентов ${pb.length}; событий модели ${evA} → ${evB}`);
  console.log(`  final разошёлся у пациентов: ${fp.length ? fp.join(' ') : 0}; по свойствам: ${ff.length ? ff.join(', ') : 0}`);
  console.log(`  history при том же final — пациенты: ${hp.length ? hp.join(' ') : 0}; свойства: ${hh.length ? hh.join(', ') : 0}`);
  if (fp.length) bad++;
}
process.exit(bad ? 1 : 0);
