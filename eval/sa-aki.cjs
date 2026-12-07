#!/usr/bin/env node
// Ph9 of document 17: check of the SA-AKI model (model/sa-aki.bsl) — a model over inferences of the AKI and sepsis models.
//
//   node eval/sa-aki.cjs <exports of the AKI + sepsis + SA-AKI run> [--json out.json]
//
// 1. Summary: status, early / late, stage; AKI that started before sepsis.
// 2. Cross-check: SA-AKI recomputed here from final inference values (sepsisOnsetAt, onsetAt and resolvedAt of AKI cases)
//    matches the model's inference. This checks the rule, not the definition: both are written from the same text.
// 3. Inferences only: direct grounds (Cause) of SA-AKI events are events of AKI and sepsis cases, parameters and clock,
//    but not records (Observation, Intervention).
// 4. Revisions: an SA-AKI event replaced by another, and what moved it — which property of which model in the new event's Cause
//    changed against the earlier Cause; separately — revocations without replacement and revisions coming from sepsis onset.
'use strict';
const fs = require('fs');
const { exportsIn, load, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const jsonOut = opt('--json', null);
const H = 3600e3, WINDOW = 7 * 24 * H, EARLY = 48 * H;
const PROPS = ['saAkiCase', 'saAkiOnsetAt', 'saAkiTiming', 'saAkiStage', 'saAkiStatus', 'akiBeforeSepsis'];
const RECORD = new Set(['Observation', 'Intervention']);

const S = { patients: 0, sepsisCases: 0, met: 0, notMet: 0, open: 0, early: 0, late: 0, akiBefore: 0, metWithAkiBefore: 0,
  checked: 0, mismatch: 0, events: 0, directRecordCause: 0, revisedEvents: 0, revoked: 0, fromSepsis: 0, casesRevised: 0,
  sepsisOnsetRevised: 0 };
const stage = tally(), why = tally(5), bad = tally(5), fromSepsis = tally(5), rows = [];

for (const file of exportsIn(dir)) {
  const g = load(file);
  S.patients++;
  const indOf = new Map(g.individuals.map(x => [x.id, x]));
  // the individual the event belongs to (nested — via parent)
  const owner = e => { let b = e; while (b && b.type !== 'Individual' && !indOf.has(b.base)) b = g.byId.get(b.base); return b && indOf.get(b.base); };
  for (const s of g.of('SepsisCase')) {
    S.sepsisCases++;
    if (g.hist(s, 'sepsisOnsetAt').length > 1) S.sepsisOnsetRevised++;
    const st = g.cur(s, 'saAkiStatus');
    S[st] = (S[st] || 0) + 1;
    if (g.cur(s, 'saAkiTiming')) S[g.cur(s, 'saAkiTiming')]++;
    if (g.cur(s, 'saAkiStage') !== undefined) stage.inc(`стадия ${g.cur(s, 'saAkiStage')}`, g.patient);
    if (g.cur(s, 'akiBeforeSepsis')) { S.akiBefore++; if (st === 'met') S.metWithAkiBefore++; }
    // 2. cross-check on final values
    const so = Date.parse(g.cur(s, 'sepsisOnsetAt'));
    const aki = g.of('AKICase').map(a => ({ a, on: Date.parse(g.cur(a, 'onsetAt')), res: g.cur(a, 'resolvedAt') }))
      .filter(x => !Number.isNaN(x.on)).sort((x, y) => x.on - y.on || (x.a < y.a ? -1 : 1));
    const inw = aki.find(x => x.on >= so && x.on <= so + WINDOW);
    const pre = aki.find(x => x.on < so && (!x.res || Date.parse(x.res) >= so));
    const exp = { saAkiCase: inw && inw.a, saAkiTiming: inw && (inw.on - so <= EARLY ? 'early' : 'late'), akiBeforeSepsis: pre && pre.a,
      saAkiStage: inw && g.cur(inw.a, 'stage') };
    S.checked++;
    const diff = Object.keys(exp).filter(k => String(exp[k]) !== String(g.cur(s, k)));
    if (diff.length) { S.mismatch++; bad.inc(`расхождение ${diff.join(', ')}`, g.patient); }
    // 3, 4. grounds and revisions
    let revised = false;
    for (const p of PROPS) {
      const h = g.hist(s, p);
      for (let i = 0; i < h.length; i++) {
        const e = h[i];
        S.events++;
        for (const c of e.cause) {
          const ce = g.byId.get(c);
          const o = ce && (ce.type === 'Individual' ? ce : owner(ce));
          if (o && RECORD.has(o.base)) { S.directRecordCause++; bad.inc(`${p}: прямое основание — запись ${o.model}`, g.patient); }
        }
        if (i === h.length - 1 && e.deleted) { S.revoked++; why.inc(`${p}: снят без замены`, `${g.patient} ${e.value}`); }
        if (i === 0) continue;
        S.revisedEvents++;
        revised = true;
        const prev = new Set(h[i - 1].cause);
        const moved = e.cause.filter(c => !prev.has(c)).map(c => g.byId.get(c)).filter(Boolean)
          .map(ce => { const o = ce.type === 'Individual' ? ce : owner(ce); return `${o ? o.model : '?'} / ${ce.type}`; });
        why.inc(`${p}: ${[...new Set(moved)].sort().join(' + ') || 'основания те же'}`, `${g.patient} ${h[i - 1].value} → ${e.value}`);
        if (moved.some(m => m.startsWith('Model SepsisCase / sepsisOnsetAt'))) { S.fromSepsis++; fromSepsis.inc(p, `${g.patient} ${h[i - 1].value} → ${e.value}`); }
      }
    }
    if (revised) S.casesRevised++;
    rows.push({ patient: g.patient, status: st, timing: g.cur(s, 'saAkiTiming'), stage: g.cur(s, 'saAkiStage'),
      sepsisOnsetAt: g.cur(s, 'sepsisOnsetAt'), saAkiOnsetAt: g.cur(s, 'saAkiOnsetAt'), akiBefore: g.cur(s, 'akiBeforeSepsis') || '',
      revisions: PROPS.reduce((n, p) => n + Math.max(0, g.hist(s, p).length - 1), 0) });
  }
}

console.log(`пациентов ${S.patients}; случаев сепсиса ${S.sepsisCases}`);
console.log(`SA-AKI: да ${S.met} (раннее ${S.early}, позднее ${S.late}); нет ${S.notMet}; окно открыто к концу наблюдения ${S.open}`);
stage.print('стадия SA-AKI:');
console.log(`ОПП, начавшееся до сепсиса и продолжающееся: ${S.akiBefore} (из них с SA-AKI в окне ${S.metWithAkiBefore})`);
console.log(`сверка по итоговым значениям: ${S.checked} случаев, расхождений ${S.mismatch}`);
console.log(`событий SA-AKI ${S.events}; прямое основание — запись: ${S.directRecordCause}`);
why.print(`пересмотров ${S.revisedEvents} у ${S.casesRevised} случаев; что сдвинуло (новые основания против прежних):`);
console.log(`снято без замены ${S.revoked}; начало сепсиса пересмотрено у ${S.sepsisOnsetRevised} случаев`);
fromSepsis.print(`пересмотров SA-AKI, в новых основаниях которых — новое начало сепсиса: ${S.fromSepsis}`);
if (S.mismatch || S.directRecordCause) bad.print('нарушения:');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary: S, rows }, null, 1));
process.exitCode = S.mismatch || S.directRecordCause ? 1 : 0;
