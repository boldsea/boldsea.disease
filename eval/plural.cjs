#!/usr/bin/env node
// K1 and K2 of document 14: two models on one graph and shared grounds.
//
//   node eval/plural.cjs <exports of the AKI + sepsis run> [--json out.json]
//
// K1 (part without the fingerprint): no observation event is duplicated — each feed record has one individual,
//   each record property has one event per value; inferences of the two models do not write into each other's properties.
//   Non-interference by the AKI fingerprint — bench/fingerprint.cjs check --ignore-models (document 15, K1).
// K2: every sepsis case with renal component ≥ 1 has an observation shared with the grounds of an AKI case of the same
//   patient. Case grounds — records reached by Cause of the case's live inferences (and those nested in the transition)
//   and pointed to by its relations. Grounds of the renal component — the same for sofaRenal on the onset antibiotic.
'use strict';
const fs = require('fs');
const { exportsIn, load, closure, tally } = require('./lib.cjs');

const argv = process.argv.slice(2);
const dir = argv[0];
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const jsonOut = opt('--json', null);

const RECORD_CONCEPTS = new Set(['Observation', 'Intervention']);
const AKI_MODELS = new Set(['Model AKICase', 'Model Creatinine', 'Model UrineOutput', 'Model Patient', 'Model RRT', 'Model Weight', 'Model Nephrotoxic']);
const V = tally(), O = tally();
const S = { patients: 0, feedIndividuals: 0, dupIndividuals: 0, dupFeedValues: 0, crossWrites: 0,
  sepsisCases: 0, renalPositive: 0, withAkiCase: 0, shared: 0, sharedCreatinine: 0, sharedUrine: 0, readsAkiOutput: 0,
  causeReachesShared: 0, noAkiCase: 0, noAkiCaseRecordOutputs: 0 };

for (const file of exportsIn(dir)) {
  const g = load(file);
  const P = g.patient;
  S.patients++;
  const records = new Map();  // record id → model
  const labelCount = new Map();
  for (const x of g.individuals) {
    if (!RECORD_CONCEPTS.has(x.base)) continue;
    records.set(x.id, x.model);
    labelCount.set(x.value, (labelCount.get(x.value) || 0) + 1);
  }
  S.feedIndividuals += records.size;
  for (const [l, n] of labelCount) if (n > 1) { S.dupIndividuals++; V.inc('К1 запись feed заведена больше одного раза', `${P}:${l}`); }
  // record properties: feed events — one per (record, property, value)
  const seen = new Set();
  for (const e of g.events) {
    if (e.actor !== 'feed' || !records.has(e.base)) continue;
    const k = `${e.base}|${e.type}|${e.value}`;
    if (seen.has(k)) { S.dupFeedValues++; V.inc('К1 значение записи feed повторено', `${P}:${k}`); }
    seen.add(k);
  }
  // engine inferences on records: the event's model is the individual's model or a model that added properties to it
  // (sepsis adds properties to Model Antibiotic and its other records; it does not write into AKI records)
  for (const e of g.events) {
    if (e.actor !== 'engine' || !records.has(e.base)) continue;
    const owner = records.get(e.base);
    if (AKI_MODELS.has(owner) && !AKI_MODELS.has(e.model)) { S.crossWrites++; V.inc(`К1 вывод чужой модели на записи ОПП: ${e.model}/${e.type}`, `${P}:${e.base}`); }
  }

  // records reached by a set of events (Cause and relation values)
  const recordsOf = evs => {
    const out = new Set();
    const add = id => { const x = g.byId.get(id); if (!x) return; if (records.has(x.base)) out.add(x.base); if (records.has(x.value)) out.add(x.value); };
    for (const e of evs) { add(e.id); for (const c of closure(g, e.id)) add(c); }
    return out;
  };
  const caseEvents = c => {
    const evs = [];
    for (const [, a] of g.props.get(c) || []) for (const e of a) if (!e.deleted) {
      evs.push(e);
      for (const [, ch] of g.props.get(e.id) || []) for (const x of ch) if (!x.deleted) evs.push(x);
    }
    return evs;
  };
  const akiCases = g.of('AKICase');
  const akiRec = recordsOf(akiCases.flatMap(caseEvents));

  for (const c of g.of('SepsisCase')) {
    S.sepsisCases++;
    const a = g.cur(c, 'onsetSuspicion');
    const renalEv = a && g.live(a, 'sofaRenal').pop();
    if (!renalEv || !(+renalEv.value >= 1)) continue;
    S.renalPositive++;
    const where = `${P}:${a}`;
    const wc = g.cur(a, 'worstCreatinine'), wu = g.cur(a, 'worstUrine');
    if (wu && g.live(wu, 'uo24h').length && g.live(wu, 'uo24h').pop().actor === 'engine') S.readsAkiOutput++;
    if (!akiCases.length) {
      // no AKI case; the same observation is grounds for AKI model inferences on the record itself (stageScr etc.)
      S.noAkiCase++;
      const akiOnRecord = wc && [...(g.props.get(wc) || [])].some(([, a]) => a.some(e => !e.deleted && e.actor === 'engine' && AKI_MODELS.has(e.model)));
      if (akiOnRecord) S.noAkiCaseRecordOutputs++;
      O.inc(`К2 почечный компонент ≥ 1, случая ОПП нет; на худшем креатинине есть выводы модели ОПП: ${akiOnRecord ? 'да' : 'нет'}`, where);
      continue;
    }
    S.withAkiCase++;
    const sepRec = recordsOf([renalEv]);
    for (const r of [wc, wu]) if (r) sepRec.add(r);
    const shared = [...sepRec].filter(r => akiRec.has(r));
    if (!shared.length) { V.inc('К2 нет общего наблюдения с основаниями случая ОПП', where); continue; }
    S.shared++;
    if (shared.some(r => records.get(r) === 'Model Creatinine')) S.sharedCreatinine++;
    if (shared.some(r => records.get(r) === 'Model UrineOutput')) S.sharedUrine++;
    // the shared observation is reached precisely via Cause of the renal score (not only via the relation value)
    const viaCause = new Set();
    for (const id of closure(g, renalEv.id)) { const x = g.byId.get(id); if (x && records.has(x.base)) viaCause.add(x.base); }
    if (shared.some(r => viaCause.has(r))) S.causeReachesShared++;
    else O.inc('К2 общее наблюдение — только через значение отношения, Cause балла до него не доходит (класс 3 журнала З4)', where);
    O.inc(`К2 общих наблюдений у случая: ${shared.length >= 10 ? '10+' : shared.length}`, where);
  }
}

console.log(`К1: пациентов ${S.patients}, записей feed ${S.feedIndividuals}; повторно заведённых ${S.dupIndividuals}, повторённых значений ${S.dupFeedValues}, выводов сепсиса на записях ОПП ${S.crossWrites}`);
console.log(`К2: случаев сепсиса ${S.sepsisCases}, с почечным компонентом ≥ 1 — ${S.renalPositive}: со случаем ОПП ${S.withAkiCase}, без него ${S.noAkiCase} (из них худший креатинин — основание выводов ОПП на записи: ${S.noAkiCaseRecordOutputs}); есть общее наблюдение ${S.shared} (креатинин ${S.sharedCreatinine}, диурез ${S.sharedUrine}); Cause балла доходит до общего ${S.causeReachesShared}; балл читает uo24h модели ОПП ${S.readsAkiOutput}`);
V.print('\n=== нарушения ===');
O.print('\n=== наблюдения ===');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary: S, violations: Object.fromEntries(V.entries()), notes: Object.fromEntries(O.entries()) }, null, 1));
process.exit(V.size ? 1 : 0);
