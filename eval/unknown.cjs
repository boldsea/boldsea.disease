// Script 2 of document 12: Z5 "unknown" ≠ "negative". The expectation is derived from the stream itself (no generator truth)
// by the model's window definitions (document 02, Sec. 5): baseline min7d — previous creatinine no older than 7 days,
// increase — previous creatinine no older than 48 h; weight — any weighing of the patient available before the hour freezes.
//
//   node eval/unknown.cjs <exports dir> <stream.jsonl> [--horizon 7200]
//
// The final graph state is checked (after all records). Baseline policy — min7d (aki-init.bsl).
'use strict';
const fs = require('fs');
const { exportsIn, load, ms, num, tally } = require('./lib.cjs');

const [dir, streamFile] = process.argv.slice(2);
if (!dir || !streamFile) { console.error('need the exports dir and the stream'); process.exit(2); }
const hArg = process.argv.indexOf('--horizon');
const HORIZON = (hArg > 0 ? +process.argv[hArg + 1] : 7200) * 1000;
const H48 = 48 * 3600e3, D7 = 7 * 24 * 3600e3, H6 = 6 * 3600e3;

// stream by patient
const stream = new Map();
for (const line of fs.readFileSync(streamFile, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const r = JSON.parse(line);
  let p = stream.get(r.patient);
  if (!p) stream.set(r.patient, (p = { scr: [], uo: [], w: [] }));
  if (r.model === 'Model Creatinine' && r.value !== undefined) p.scr.push({ id: r.id, t: ms(r.observedAt) });
  if (r.model === 'Model UrineOutput' && r.value !== undefined) p.uo.push({ id: r.id, t: ms(r.observedAt), a: ms(r.availableAt) });
  if (r.model === 'Model Weight' && r.value !== undefined) p.w.push({ id: r.id, t: ms(r.observedAt), a: ms(r.availableAt) });
}

const V = tally(), O = tally();
const C = { scr: 0, uo: 0, cases: 0, complete: 0, partial: 0, notAssessable: 0, partialStage0: 0 };
const asSet = a => [...a].sort().join(',');

for (const file of exportsIn(dir)) {
  const g = load(file), P = g.patient, s = stream.get(P);
  if (!s) { V.inc('пациента нет в потоке', P); continue; }

  // ---------- creatinine ----------
  for (const x of s.scr) {
    C.scr++;
    const prior = s.scr.filter(y => y.t < x.t);
    const has48 = prior.some(y => x.t - y.t <= H48), has7 = prior.some(y => x.t - y.t <= D7);
    const want = has48 && has7 ? 'complete' : has7 || has48 ? 'partial' : 'notAssessable';
    const wantMissing = asSet([...(has7 ? [] : ['baseline']), ...(has48 ? [] : ['prior48h'])]);
    const got = g.cur(x.id, 'assessment'), gotMissing = asSet(g.all(x.id, 'missing')), st = g.cur(x.id, 'stageScr');
    const where = `${P}:${x.id}`;
    if (got === undefined) { V.inc('креатинин: assessment не записан', where); continue; }
    C[got] = (C[got] || 0) + 1;
    if (got !== want) V.inc(`креатинин: assessment ${got}, по потоку ${want}`, where);
    if (gotMissing !== wantMissing) V.inc(`креатинин: missing [${gotMissing}], по потоку [${wantMissing}]`, where);
    if (got === 'notAssessable' && st !== undefined) V.inc('креатинин: «не оценивается», но stageScr записан', where);
    if (got !== 'notAssessable' && st === undefined) V.inc('креатинин: оценивается, но stageScr нет', where);
    if (got === 'partial' && num(st) === 0) C.partialStage0++;
  }

  // ---------- urine output ----------
  const firstW = s.w.length ? Math.min(...s.w.map(w => w.a)) : undefined;
  for (const x of s.uo) {
    C.uo++;
    const where = `${P}:${x.id}`;
    const wKg = g.cur(x.id, 'weightKg'), miss = g.all(x.id, 'missing'), st = g.cur(x.id, 'stageUo');
    const frozenAt = x.a + HORIZON;           // freeze not before the horizon; at the nearest tick after it
    const wAvailable = firstW !== undefined && firstW <= frozenAt;
    if (wKg === undefined) {
      if (!miss.includes('weight')) V.inc('диурез: массы нет, а missing не называет weight', where);
      if (st !== undefined) V.inc('диурез: массы нет, а stageUo записан', where);
      if (wAvailable) {
        // weight became available between the horizon and the freeze tick — allowed within the tick step
        if (firstW > frozenAt - 3600e3) O.inc('диурез: масса доступна у самой границы заморозки (в пределах тика)', where);
        else V.inc('диурез: масса доступна до заморозки часа, а weightKg нет', where);
      } else if (firstW !== undefined) O.inc('диурез: масса появилась после заморозки часа (горизонт recalcHorizon)', where);
    } else {
      if (miss.includes('weight')) V.inc('диурез: масса есть, а missing называет weight', where);
      const full = s.uo.filter(y => y.t <= x.t && x.t - y.t < H6).length >= 6;
      if (full && st === undefined && !miss.includes('uoWindow')) V.inc('диурез: окно 6 ч заполнено и масса есть, а stageUo нет и uoWindow не назван', where);
      if (!full && st !== undefined) O.inc('диурез: stageUo при неполном окне 6 ч по потоку', where);
      if (!full && !miss.includes('uoWindow')) O.inc('диурез: окно 6 ч неполно по потоку, а uoWindow не назван (заморозка до прихода часов)', where);
    }
  }

  // ---------- recommendation to measure weight ----------
  for (const c of g.of('AKICase')) {
    C.cases++;
    const rec = g.cur(c, 'recMeasureWeight');
    const noW = s.w.length === 0, hasUo = s.uo.length > 0;
    const yes = rec === 'true' || rec === '1';
    if (noW && hasUo && !yes) V.inc('случай: массы нет вовсе, диурез есть, а recMeasureWeight не выставлен', `${P}:${c}`);
    if (!noW && yes) O.inc('случай: recMeasureWeight при наличии взвешивания (масса пришла после заморозки части часов)', `${P}:${c}`);
    if (noW && hasUo && yes) O.inc('случай: recMeasureWeight выставлен, массы нет вовсе', `${P}:${c}`);
  }
}

console.log(`креатининов ${C.scr} (complete ${C.complete || 0}, partial ${C.partial || 0}, notAssessable ${C.notAssessable || 0}; partial со стадией 0 — ${C.partialStage0}); часов диуреза ${C.uo}; случаев ${C.cases}`);
V.print('\n=== нарушения ===');
O.print('\n=== наблюдения для разбора ===');
process.exit(V.size ? 1 : 0);
