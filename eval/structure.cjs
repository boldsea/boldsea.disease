// Script 1 of document 12: structural check of exports — Z3 (transition as an event), Z4 (traceability),
// Z8 (episodes and attribution). No reference or generator truth needed.
//
//   node eval/structure.cjs <exports dir> [--json out.json] [--profile eval/profiles/<model>.cjs]
//
// The shared part (Z1, Z3 — transition structure, Z4) works from the profile vocabulary; checks by model definitions
// (stage content, episodes, attribution) — in the profile's checkCase / checkPatient. At the end — the log of traceability
// failures by three classes (document 13, Sec. 2).
//
// Exit code 1 — hard criteria violated (marked "violation"); "observation" — material for review.
'use strict';
const { exportsIn, load, closure, ms, num, tally, profileFromArgs } = require('./lib.cjs');

const { profile: M, rest: args } = profileFromArgs(process.argv.slice(2));
const dir = args[0];
if (!dir) { console.error('need the exports dir'); process.exit(2); }
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;

const K = M.case;
const CHILDREN = K.transitionChildren, TT = K.transitionTimes || {};
const SERVICE = new Set(M.settings);

const V = {}; // violations: key -> tally
const O = {}; // observations
const v = (k, key, ex) => (V[k] = V[k] || tally()).inc(key, ex);
const o = (k, key, ex, by) => (O[k] = O[k] || tally()).inc(key, ex, by);
const C = { patients: 0, cases: 0, transitionEvents: 0, liveOutputs: 0, engineEvents: 0, records: 0 };
// log of traceability failures (document 13, Sec. 2)
const J = { condition: tally(), absence: tally(), unchangedValue: tally(), expectedStale: tally() };
const stale = (key, ex) => ((M.expectedStale || {})[key] ? J.expectedStale : J.unchangedValue).inc(key, ex);

for (const file of exportsIn(dir)) {
  const g = load(file);
  const P = g.patient;
  C.patients++;
  if ((g.rejections || []).length) v('З1', 'отклонённые записи', P);
  if ((g.futureViolations || []).length) v('З1', 'подача раньше доступности', P);

  // ---------- Z4.1, Z4.3: engine events ----------
  for (const e of g.events) {
    if (e.actor !== 'engine') continue;
    C.engineEvents++;
    if (!e.model) v('З4.3', 'событие движка без model', `${P}:${e.type}`);
    if (!e.cause.length) {
      o('З4.1 пустой Cause у событий движка (модель | свойство = значение)', `${e.model} | ${e.type} = ${e.value}${e.deleted ? ' (в истории)' : ''}`, P);
      if (!e.deleted && e.base !== M.clock) J.absence.inc(`${e.model} | ${e.type} = ${e.value}`, P);
    }
  }

  // ---------- stream records ----------
  const records = new Map(); // id -> {model, t, patient}
  for (const ind of g.individuals) {
    if (ind.deleted || !M.records.concepts.includes(ind.base)) continue;
    const t = ms(M.records.time.map(p => g.cur(ind.id, p)).find(x => x !== undefined));
    records.set(ind.id, { model: ind.model, t, patient: g.cur(ind.id, M.records.patient) });
  }
  C.records += records.size;

  // Z4.4: explicit grounds relations for a pick from a series; value matches, relation is in the inference's Cause
  const pair = (base, b) => {
    const val = g.live(base, b.value).pop();
    const rel = g.live(base, b.relation).pop();
    if (!val) return;
    if (!rel) { v('З4.4', `${b.value}: значение без отношения ${b.relation}`, `${P}:${base}`); return; }
    const want = b.pick(g, rel.value);
    const staleBasis = val.cause.some(id => (g.byId.get(id) || {}).deleted);
    if (want !== undefined && String(want) !== String(val.value)) {
      // Immutable value fixed before its grounds were revised by a late record
      if (staleBasis) o('З4.4 значение зафиксировано (Immutable) до пересмотра основания', b.value, `${P}:${base}`);
      else v('З4.4', `${b.value}: значение не совпадает с выбранным наблюдением`, `${P}:${base}`);
    }
    // the chosen observation changed but the value is the same → no new event, Cause points to the earlier relation
    if (!val.cause.includes(rel.id) && !closure(g, val.id).has(rel.id)) {
      o('З4.5 значение не изменилось, основание сменилось — Cause указывает на прежнее', `${b.value} ← ${b.relation}`, `${P}:${base}`);
      stale(`${b.value} ← ${b.relation}`, `${P}:${base}`);
    }
  };
  for (const [id, x] of records) for (const b of M.basisPairs) if (b.at === x.model && (!b.when || b.when(g, id))) pair(id, b);

  // ---------- cases ----------
  const cases = g.of(K.concept).sort((a, b) => K.order(a) - K.order(b));
  C.cases += cases.length;
  const ctx = { P, records, v, o, evidOwner: new Map() };
  for (const c of cases) {
    const where = `${P}:${c}`;
    // Z3: transition — an event with grounds and nested properties
    const transitions = g.hist(c, K.transition);
    if (!transitions.length) o('З3 случай без перехода', `нет ни одного события ${K.transition}`, where);
    let prev;
    for (const s of transitions) {
      C.transitionEvents++;
      if (!s.cause.length) v('З3', `событие ${K.transition} без Cause`, where);
      for (const ch of CHILDREN) if (!g.live(s.id, ch).length && !g.hist(s.id, ch).length) v('З3', `у перехода нет ${ch}`, `${where} ${K.transition}=${s.value}`);
      const so = ms(g.cur(s.id, TT.observed)), ra = ms(g.cur(s.id, TT.recognized)), d = num(g.cur(s.id, TT.delay));
      if (so !== undefined && ra !== undefined && ra < so) v('З3', `${TT.recognized} раньше ${TT.observed}`, `${where} ${K.transition}=${s.value}`);
      if (d !== undefined && d < 0) v('З3', `${TT.delay} < 0`, `${where} ${K.transition}=${s.value}`);
      if (so !== undefined && ra !== undefined && d !== undefined && Math.abs((ra - so) / 1000 - d) > 1) v('З3', `${TT.delay} ≠ ${TT.recognized} − ${TT.observed}`, `${where} ${K.transition}=${s.value}`);
      if (prev !== undefined && num(s.value) < prev) o('З3 переход вниз (пересмотр)', `${prev} → ${s.value}`, where);
      if (prev !== undefined && num(s.value) === prev) o('З3 повторное событие того же значения перехода', `${s.value}`, where);
      prev = num(s.value);
    }
    for (const b of M.basisPairs) if (b.at === 'case' && (!b.when || b.when(g, c))) pair(c, b);

    // Z4.6: case birth — a record property naming the case; the birth grounds must be in the Cause closure.
    // The birth condition is in Condition, and condition reads are not written to Cause (Pp4, D-184)
    {
      const L = K.birth.label;
      const birth = g.events.find(e => e.type === L && e.value === c && !e.deleted) || g.events.find(e => e.type === L && e.value === c);
      if (!birth) v('З4.6', `не найден ${L}, родивший случай`, where);
      else {
        const cl = closure(g, birth.id);
        const grounded = [...cl].some(id => { const x = g.byId.get(id); return x && K.birth.grounds.includes(x.type); });
        if (!grounded) {
          v('З4.6', `рождение случая: основания (${K.birth.grounds.join(' / ')}) нет в Cause`, where);
          J.condition.inc(`${K.concept} ← ${L}`, where);
        }
      }
    }

    // Z4.2: the Cause closure of the case's live inferences reaches feed records
    const outs = [];
    for (const t of K.outputs) outs.push(...g.live(c, t));
    for (const s of g.live(c, K.transition)) for (const ch of CHILDREN) outs.push(...g.live(s.id, ch));
    for (const e of outs) {
      C.liveOutputs++;
      // a nested transition property also relies on the transition itself (parent event)
      const cl = closure(g, e.id);
      if (CHILDREN.includes(e.type) && g.byId.has(e.base)) { cl.add(e.base); for (const x of closure(g, e.base)) cl.add(x); }
      let feed = 0;
      for (const id of cl) {
        const x = g.byId.get(id);
        if (!x) { v('З4.2', 'ссылка Cause на отсутствующее событие', `${where} ${e.type}`); continue; }
        if (x.actor === 'feed') feed++;
        if (x.cause.length) continue;
        const kind = x.actor === 'feed' ? 'запись feed'
          : SERVICE.has(x.base) ? `параметр ${x.base}`
          : x.base === M.clock ? 'часы'
          : x.actor === 'engine' ? `вывод движка без Cause (${x.type})`
          : `${x.actor}/${x.type}`;
        o('З4.2 листья замыкания Cause выводов случая', kind);
        if (x.deleted) o('З4.2 в замыкании — отозванные события (по типу листа)', kind);
      }
      if (!feed) v('З4.2', `вывод не опирается ни на одну запись feed: ${e.type}`, where);
      for (const id of e.cause) {
        const x = g.byId.get(id);
        if (x && x.deleted && x.base !== M.clock) {
          o('З4.5 значение не изменилось, основание сменилось — Cause указывает на прежнее', `${e.type} ← ${x.type}`, where);
          stale(`${e.type} ← ${x.type}`, where);
        }
      }
    }
    if (M.checkCase) M.checkCase(g, c, ctx);
  }
  if (M.checkPatient) M.checkPatient(g, cases, ctx);
}

// ---------- report ----------
console.log(`профиль ${M.name}; экспортов ${C.patients}; случаев ${C.cases}; событий ${K.transition} ${C.transitionEvents}; действующих выводов случая ${C.liveOutputs}; событий движка ${C.engineEvents}; записей ${C.records}`);
console.log('\n=== нарушения ===');
let bad = 0;
for (const k of Object.keys(V).sort()) { V[k].print(k); bad += V[k].total(); }
if (!bad) console.log('нет');
console.log('\n=== наблюдения для разбора ===');
for (const k of Object.keys(O).sort()) O[k].print(k);
console.log('\n=== журнал отказов прослеживаемости (документ 13, разд. 2) ===');
J.condition.print(`1. основание в Condition — рождение случая без основания в Cause: ${J.condition.total()}`, '     ');
J.absence.print(`2. вывод из отсутствия — действующие события движка с пустым Cause: ${J.absence.total()}`, '     ');
J.unchangedValue.print(`3. основание сменилось при неизменном значении: ${J.unchangedValue.total()}`, '     ');
if (J.expectedStale.size) J.expectedStale.print(`   ожидаемо по устройству модели (expectedStale профиля), не отказ: ${J.expectedStale.total()}`, '     ');
if (jsonOut) {
  const dump = t => Object.fromEntries(Object.entries(t).map(([k, x]) => [k, Object.fromEntries(x.entries())]));
  require('fs').writeFileSync(jsonOut, JSON.stringify({ dir, profile: M.name, counts: C, violations: dump(V), observations: dump(O), journal: dump(J) }, null, 1));
}
process.exit(bad ? 1 : 0);
