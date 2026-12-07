#!/usr/bin/env node
// K5 of document 14: contribution of real MIMIC availability delays to the moment of sepsis recognition.
//
//   node eval/sepsis-delay.cjs <exports of the normal run> <exports of the oracle run> [--json out.json]
//
// For each case common to both runs:
//   recognition delay — sepsisRecognizedAt − sepsisOnsetAt (normal and oracle);
//   availability contribution — sepsisRecognizedAt of normal − of oracle;
//   trigger record — feed records fed at the recognition moment of the normal run (commits with the same clock time);
//     its availability delay (availableAt − observedAt / startedAt) and model — whose delay set the moment.
// The model does not read the culture result (suspicion is by the fact of sampling), so it must not be the trigger.
'use strict';
const fs = require('fs');
const path = require('path');
const { exportsIn, load, ms, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const [dirA, dirB] = argv;
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const jsonOut = opt('--json', null);
const H = 3600e3;

const V = tally(), O = tally(), trig = tally();
const rows = [];
for (const fa of exportsIn(dirA)) {
  const fb = path.join(dirB, path.basename(fa));
  if (!fs.existsSync(fb)) { V.inc('нет пары в оракульном прогоне', path.basename(fa)); continue; }
  const a = load(fa);
  const ca = a.of('SepsisCase');
  if (!ca.length) continue;
  const b = load(fb);
  const P = a.patient;
  const c = ca[0];
  if (!b.of('SepsisCase').includes(c)) { V.inc('случая нет в оракульном прогоне', P); continue; }
  const info = g => { const on = g.live(c, 'sepsisOnsetAt').pop(); const first = g.hist(c, 'sepsisOnsetAt')[0];
    return { onset: on.value, rec: ms(g.cur(first.id, 'sepsisRecognizedAt') || g.hist(first.id, 'sepsisRecognizedAt')[0].value) }; };
  const A = info(a), B = info(b);
  if (A.onset !== B.onset) V.inc('начало сепсиса зависит от порядка подачи', `${P} ${A.onset} / ${B.onset}`);
  const lag = (A.rec - B.rec) / H;
  if (lag < 0) V.inc('распознано раньше, чем в оракуле', `${P} ${lag.toFixed(1)} ч`);
  // records fed at the recognition moment
  const at = new Date(A.rec).toISOString();
  const fed = [];
  const commits = JSON.parse(fs.readFileSync(fa, 'utf8')).commits;   // lib.load does not keep commits
  for (const x of commits) if (x.clock === at && x.actor === 'feed') fed.push(x.label);
  const recs = fed.map(id => {
    const ind = a.individuals.find(e => e.id === id);
    const model = ind ? ind.model : '?';
    const t0 = ms(a.cur(id, 'observedAt') || a.cur(id, 'startedAt'));
    return { id, model, delayH: t0 !== undefined ? (A.rec - t0) / H : null };
  });
  const key = recs.length ? [...new Set(recs.map(r => r.model))].sort().join(' + ') : 'нет записи (тик часов)';
  trig.inc(key, P);
  if (recs.some(r => r.model === 'Model Culture' && a.cur(r.id, 'result') !== undefined && ms(a.cur(r.id, 'observedAt')) !== A.rec)) O.inc('в момент распознавания пришёл результат посева (обновление записи)', P);
  rows.push({ patient: P, onset: A.onset, recognized: at, oracleRecognized: new Date(B.rec).toISOString(), delayH: (A.rec - ms(A.onset)) / H,
    oracleDelayH: (B.rec - ms(B.onset)) / H, lagH: lag, trigger: recs });
}
const q = (arr, p) => { if (!arr.length) return '—'; const s = [...arr].sort((u, w) => u - w); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))].toFixed(1); };
const dist = arr => `n=${arr.length}, медиана ${q(arr, 0.5)}, p90 ${q(arr, 0.9)}, макс ${q(arr, 1)}`;
const lags = rows.map(r => r.lagH);
console.log(`случаев ${rows.length}`);
console.log(`задержка распознавания (от клинического начала), ч: обычный ${dist(rows.map(r => r.delayH))}; оракул ${dist(rows.map(r => r.oracleDelayH))}`);
console.log(`вклад доступности (обычный − оракул), ч: ${dist(lags)}; нулевой у ${lags.filter(x => x === 0).length}`);
trig.print('\n=== запись-триггер распознавания (модель) ===');
console.log('\nзадержка доступности записи-триггера, ч: ' + dist(rows.flatMap(r => r.trigger.map(t => t.delayH)).filter(x => x !== null)));
V.print('\n=== нарушения ===');
O.print('\n=== наблюдения ===');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, triggers: Object.fromEntries(trig.entries()), violations: Object.fromEntries(V.entries()) }, null, 1));
process.exit(V.size ? 1 : 0);
