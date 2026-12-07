// Script 4 of document 12: Z7 two time scales. Normal run (fed by availableAt) against the oracle run
// (--oracle: availableAt := observedAt). Clinical time does not depend on availability; the recognition moment does.
//
//   node eval/timescales.cjs <normal run exports> <oracle run exports> [--profile …]
//
// Model vocabulary (case, transition and its times, clock-dependent properties) — from the profile, default eval/profiles/aki.cjs.
'use strict';
const path = require('path');
const { exportsIn, load, ms, num, tally, profileFromArgs } = require('./lib.cjs');

const { profile: M, rest } = profileFromArgs(process.argv.slice(2));
const [dirA, dirB] = rest;
if (!dirA || !dirB) { console.error('need two exports dirs'); process.exit(2); }

// properties that by design depend on feed time (clock, recommendations, freeze, relation history)
const CLOCK_DEPENDENT = new Set(M.clockDependent);
const CLINICAL = M.clinicalTimes;
const K = M.case, TT = K.transitionTimes;

const V = tally(), O = tally(), diffTypes = tally();
const lag = [], delayA = [], delayB = [];
const C = { patients: 0, cases: 0, stages: 0 };

// case transitions: value → { recognized (first event with this value), observed (live) }
function transitions(g, c) {
  const m = new Map();
  for (const s of g.hist(c, K.transition)) {
    const k = s.value, ra = ms(g.cur(s.id, TT.recognized) || (g.hist(s.id, TT.recognized)[0] || {}).value);
    const so = g.cur(s.id, TT.observed);
    const x = m.get(k);
    if (!x) m.set(k, { ra, so, delay: num(g.cur(s.id, TT.delay)) });
    else if (so !== undefined && !s.deleted) x.so = so;
  }
  return m;
}

for (const fa of exportsIn(dirA)) {
  const fb = path.join(dirB, path.basename(fa));
  let a, b;
  try { a = load(fa); b = load(fb); } catch (e) { V.inc('нет пары в оракульном прогоне', path.basename(fa)); continue; }
  const P = a.patient;
  C.patients++;
  const ca = a.of(K.concept).sort(), cb = b.of(K.concept).sort();
  if (ca.join() !== cb.join()) { V.inc('разный состав случаев', `${P}: [${ca}] / [${cb}]`); }
  for (const c of ca.filter(x => cb.includes(x))) {
    C.cases++;
    for (const t of CLINICAL) {
      const x = a.cur(c, t), y = b.cur(c, t);
      if (x !== y) V.inc(`${t} различается`, `${P}:${c} ${x} / ${y}`);
    }
    const ta = transitions(a, c), tb = transitions(b, c);
    const ka = [...ta.keys()].join('→'), kb = [...tb.keys()].join('→');
    if (ka !== kb) O.inc('разная последовательность стадий (обычный / оракул)', `${P}:${c} ${ka} / ${kb}`);
    for (const [k, x] of ta) {
      const y = tb.get(k);
      if (!y) continue;
      C.stages++;
      if (x.so !== y.so) V.inc('stageObservedAt различается', `${P}:${c} стадия ${k}: ${x.so} / ${y.so}`);
      if (x.ra !== undefined && y.ra !== undefined) {
        const d = (x.ra - y.ra) / 3600e3;
        if (d < 0) V.inc('распознано раньше, чем в оракуле', `${P}:${c} стадия ${k}: ${d.toFixed(1)} ч`);
        lag.push(d);
      }
      if (x.delay !== undefined) delayA.push(x.delay / 3600);
      if (y.delay !== undefined) delayB.push(y.delay / 3600);
    }
  }
  // all other live values of individuals (except nested and clock-dependent)
  const keys = new Set();
  for (const g of [a, b]) for (const [base, m] of g.props) { if (base.startsWith('#')) continue; for (const t of m.keys()) if (!CLOCK_DEPENDENT.has(t)) keys.add(base + '\u0000' + t); }
  for (const k of keys) {
    const [base, t] = k.split('\u0000');
    const x = a.all(base, t).sort().join('|'), y = b.all(base, t).sort().join('|');
    if (x !== y) diffTypes.inc(t, `${P}:${base}`);
  }
}

const q = (arr, p) => { if (!arr.length) return '—'; const s = [...arr].sort((u, w) => u - w); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))].toFixed(2); };
const dist = arr => `n=${arr.length}, медиана ${q(arr, 0.5)}, p90 ${q(arr, 0.9)}, макс ${q(arr, 1)}`;
console.log(`пациентов ${C.patients}; общих случаев ${C.cases}; переходов в сравнении ${C.stages}`);
console.log(`\nвклад доступности, ч (${TT.recognized} обычный − оракул): ${dist(lag)}; доля нулевых ${lag.length ? (lag.filter(x => x === 0).length / lag.length * 100).toFixed(0) : '—'} %`);
console.log(`recognitionDelay обычного прогона, ч: ${dist(delayA)}`);
console.log(`recognitionDelay оракульного прогона, ч: ${dist(delayB)}`);
V.print('\n=== нарушения ===');
O.print('\n=== наблюдения для разбора ===');
diffTypes.print('\n=== различия прочих действующих значений (свойство: число индивидов) ===');
process.exit(V.size ? 1 : 0);
