#!/usr/bin/env node
// Counterfactuals on MIMIC stream edits (document 14, Sec. 4; K3, K5): variants of admissions with a sepsis case.
// Edits are made without the disease model, from inferences of the original run (which antibiotic and culture form a pair).
//
//   node eval/sepsis-variants.cjs make   <original run exports> <stream.jsonl> <variants dir> [--patients 10] [--seed 2] [--max-ms 30000] [--only P1,P2]
//   node eval/sepsis-variants.cjs report <original run exports> <variant exports> <variants.json> [--json out.json]
//
// make writes <dir>/stream.jsonl (variant records only) and variants.json in the eval/counterfactual.cjs format:
// a variant is a copy of admission P under label P~cfN (label replaced in all record lines).
// Edit kinds:
//   remove_culture   — remove the pair culture (all lines of the record);
//   shift_antibiotic — shift the onset antibiotic so that the pair culture leaves the window: culture was before the antibiotic —
//                      antibiotic 73 h after the culture; culture was after — antibiotic 25 h before the culture;
//   delay_result     — the pair culture result is available 72 h later (availableAt and resultAt of the result line);
//   delay_lab        — the worst observation of the SOFA component with the highest score (except kidneys) is available 24 h later;
//   delay_onset_pair — cultures of onset suspicion pairs are available 48 h after the next met suspicion
//                      (if it exists and its pair is another culture): sepsis onset is first later, then revised backwards (Ph9).
// report: what happened to the variant's sepsis case — whether it exists, onset, recognition moment; expectations per edit kind.
'use strict';
const fs = require('fs');
const path = require('path');
const { load, ms, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const mode = argv[0];
const H = 3600e3, iso = t => new Date(t).toISOString();
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const WORST = [['sofaResp', 'worstGas'], ['sofaCoag', 'worstPlatelets'], ['sofaLiver', 'worstBilirubin'], ['sofaCns', 'worstGcs']];

if (mode === 'make') {
  const [, dirA, streamFile, outDir] = argv;
  const nP = +opt('--patients', 10), seed = +opt('--seed', 2), maxMs = +opt('--max-ms', 30000);
  fs.mkdirSync(outDir, { recursive: true });
  const man = JSON.parse(fs.readFileSync(path.join(dirA, 'manifest.json'), 'utf8'));
  const R = rng(seed);
  const cand = man.patients.filter(p => p.ms <= maxMs).map(p => p.patient).sort();
  const byP = new Map();
  for (const line of fs.readFileSync(streamFile, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (!byP.has(r.patient)) byP.set(r.patient, []);
    byP.get(r.patient).push(r);
  }
  const pool = [];
  for (const P of cand) { const g = load(path.join(dirA, P + '.json')); if (g.of('SepsisCase').length) pool.push(P); }
  const only = opt('--only', null);
  const pick = only ? only.split(',').filter(P => pool.includes(P)) : [];
  while (!only && pick.length < nP && pool.length) pick.push(pool.splice(Math.floor(R() * pool.length), 1)[0]);
  const out = [], variants = [];
  for (const P of pick.sort()) {
    const g = load(path.join(dirA, P + '.json'));
    const c = g.of('SepsisCase')[0];
    const a = g.cur(c, 'onsetSuspicion'), cx = g.cur(a, 'pairCulture');
    const before = g.cur(a, 'cultureBefore') !== undefined;
    const recs = byP.get(P);
    let n = 0;
    const emit = (kind, edit, changes, note) => {
      const tag = `${P}~cf${++n}`;
      const rows = edit(recs.map(r => JSON.parse(JSON.stringify(r)))).filter(Boolean)
        .map(r => JSON.parse(JSON.stringify(r).split(P).join(tag)));
      for (const r of rows) out.push(JSON.stringify(r));
      variants.push({ basePatient: P, variant: tag, kind, note, changes: changes.map(ch => ({ ...ch, id: ch.originalId && ch.op !== 'remove' ? ch.originalId.split(P).join(tag) : undefined })) });
    };
    emit('remove_culture', rs => rs.filter(r => r.id !== cx), [{ op: 'remove', originalId: cx }], `посев ${cx}`);
    const cxAt = ms(g.cur(cx, 'observedAt'));
    const newAbx = before ? cxAt + 73 * H : cxAt - 25 * H;
    const d = newAbx - ms(g.cur(a, 'startedAt'));   // update lines (end) without startedAt are shifted by the same
    emit('shift_antibiotic', rs => rs.map(r => {
      if (r.id !== a) return r;
      if (r.startedAt) r.startedAt = iso(ms(r.startedAt) + d);
      if (r.availableAt) r.availableAt = iso(ms(r.availableAt) + d);
      if (r.endedAt) r.endedAt = iso(ms(r.endedAt) + d);
      return r;
    }), [{ op: 'shift', originalId: a }], `${a} → ${iso(newAbx)} (посев ${before ? 'до' : 'после'})`);
    const hasResult = recs.some(r => r.id === cx && r.result !== undefined);
    if (hasResult) emit('delay_result', rs => rs.map(r => {
      if (r.id !== cx || r.result === undefined) return r;
      r.availableAt = iso(ms(r.availableAt) + 72 * H);
      if (r.resultAt) r.resultAt = iso(ms(r.resultAt) + 72 * H);
      return r;
    }), [{ op: 'shift', originalId: cx }], `результат ${cx} +72 ч`);
    const top = WORST.map(([s, rel]) => [Number(g.cur(a, s) || 0), g.cur(a, rel)]).filter(([v, r]) => v > 0 && r).sort((x, y) => y[0] - x[0])[0];
    if (top) emit('delay_lab', rs => rs.map(r => {
      if (r.id !== top[1]) return r;
      r.availableAt = iso(ms(r.availableAt) + 24 * H);
      return r;
    }), [{ op: 'shift', originalId: top[1] }], `${top[1]} (балл ${top[0]}) +24 ч`);
    // delay_onset_pair (Ph9): cultures of onset suspicion pairs are available 48 h after the next met suspicion
    const met = g.ofModel('Model Antibiotic').filter(x => g.cur(x, 'sepsisStatus') === 'met').map(x => ({ x, t: ms(g.cur(x, 'suspicionAt')) }));
    const t0 = ms(g.cur(a, 'suspicionAt')), t1 = Math.min(...met.map(m => m.t).filter(t => t > t0));
    const early = new Set(met.filter(m => m.t === t0).map(m => g.cur(m.x, 'pairCulture')).filter(Boolean));
    const later = new Set(met.filter(m => m.t > t0).map(m => g.cur(m.x, 'pairCulture')).filter(Boolean));
    if (Number.isFinite(t1) && early.size && ![...early].some(c => later.has(c))) emit('delay_onset_pair', rs => rs.map(r => {
      if (!early.has(r.id)) return r;
      r.availableAt = iso(Math.max(ms(r.availableAt), t1 + 48 * H));
      if (r.resultAt) r.resultAt = iso(Math.max(ms(r.resultAt), t1 + 48 * H));
      return r;
    }), [...early].map(c => ({ op: 'shift', originalId: c })), `посевы ${[...early].join(', ')} доступны с ${iso(t1 + 48 * H)} (следующее подозрение ${iso(t1)})`);
  }
  fs.writeFileSync(path.join(outDir, 'stream.jsonl'), out.join('\n') + '\n');
  fs.writeFileSync(path.join(outDir, 'variants.json'), JSON.stringify({ variants }, null, 1));
  console.log(`госпитализаций ${pick.length}, вариантов ${variants.length}, записей ${out.length} → ${outDir}`);
  process.exit(0);
}

if (mode !== 'report') { console.error('mode: make | report'); process.exit(2); }
const [, dirA, dirB, variantsFile] = argv;
const jsonOut = opt('--json', null);
const variants = JSON.parse(fs.readFileSync(variantsFile, 'utf8')).variants;
const V = tally(), O = tally();
const rows = [];
for (const vr of variants) {
  const P = vr.basePatient, tag = vr.variant;
  const fB = path.join(dirB, tag + '.json');
  if (!fs.existsSync(fB)) { V.inc('нет экспорта варианта', tag); continue; }
  const a = load(path.join(dirA, P + '.json')), b = load(fB);
  const norm = s => (typeof s === 'string' ? s.split(tag).join(P) : s);
  const info = g => {
    const c = g.of('SepsisCase')[0];
    if (!c) return { sepsis: false };
    const on = g.live(c, 'sepsisOnsetAt').pop();
    return { sepsis: true, onset: on && on.value, recognized: on && g.cur(on.id, 'sepsisRecognizedAt'), via: norm(g.cur(c, 'onsetSuspicion')),
      culture: norm(g.cur(g.cur(c, 'onsetSuspicion'), 'pairCulture')) };
  };
  const A = info(a), B = info(b);
  const dOnset = A.sepsis && B.sepsis ? (ms(B.onset) - ms(A.onset)) / H : null;
  const dRec = A.sepsis && B.sepsis ? (ms(B.recognized) - ms(A.recognized)) / H : null;
  const outcome = !B.sepsis ? 'сепсиса нет' : dOnset === 0 && dRec === 0 ? 'без изменений' : dOnset === 0 ? 'начало то же, распознан иначе' : 'начало сдвинуто';
  rows.push({ variant: tag, kind: vr.kind, note: vr.note, outcome, dOnsetH: dOnset, dRecognizedH: dRec, before: A, after: B });
  O.inc(`${vr.kind}: ${outcome}`, `${tag}${dOnset ? ` начало ${dOnset.toFixed(1)} ч` : ''}${dRec ? ` распознан ${dRec > 0 ? '+' : ''}${dRec.toFixed(1)} ч` : ''}`);
  // expectations per edit kind
  if (vr.kind === 'delay_result' && outcome !== 'без изменений') V.inc('задержка результата посева изменила сепсис (модель не читает результат)', tag);
  if (vr.kind === 'delay_lab' && B.sepsis && dRec < 0) V.inc('задержка анализа ускорила распознавание', tag);
  if (vr.kind === 'delay_lab' && B.sepsis && dOnset !== 0) O.inc('delay_lab: клиническое начало сдвинулось (другое подозрение стало первым)', tag);
  if ((vr.kind === 'remove_culture' || vr.kind === 'shift_antibiotic') && B.sepsis && B.via === A.via && B.culture === A.culture) V.inc(`${vr.kind}: пара начала осталась прежней`, tag);
  if (b.rejections.length || b.futureViolations.length) V.inc('отклонения или «будущее» у варианта', tag);
}
for (const r of rows) console.log(`${r.variant}\t${r.kind}\t${r.outcome}\t${r.dOnsetH ?? ''}\t${r.dRecognizedH ?? ''}\t${r.note}`);
O.print('\n=== исходы ===');
V.print('\n=== нарушения ожиданий ===');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ rows, outcomes: Object.fromEntries(O.entries()), violations: Object.fromEntries(V.entries()) }, null, 1));
process.exit(V.size ? 1 : 0);
