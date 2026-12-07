// Minimal examples for the letter to the architect (document 20): Ye1b and Ye5. Example Ye9 — probe/cycle.cjs.
//
//   node probe/architect.cjs
//
// Schema without a subject domain. Episode Ep with start, records Rec with time t, parameters Settings.w.
//
// Ye1b — what goes into the Cause of a query inference when candidates exist and when they do not:
//   n       = Count($(Rec, t >= $.start, t <= $.start + @("Settings").w))       — count in the window
//   any     = Count(…) > 0                                                       — "present / absent in the window"
//   first   = First($(Rec, …))                                                    — relation to the first in the window
//   hasFirst = IsDefined($$.first)                                                — "absent in the window" via the relation
//   Prints the Cause of each inference: which events it holds (start, w, records).
//
// Ye5 — a silent strict miss when comparing a missing property:
//   unable = @.ref.flag == "unable"   on a record without flag → U, no event
//   total  = Condition: IsDefined($$.unable) → never fires
//   Prints what commit returned (ok, diagnostics) and how many unable / total events there are.
'use strict';
const root = require('../replayer/boldsea-root.cjs').boldseaRoot();
const fs = require('fs');
const { EventFlowStorage } = require(root + '/packages/eventflow-core/dist/engine/storage');
const { loadGenesisMetaFromText } = require(root + '/packages/eventflow-bsl/dist');
const meta = loadGenesisMetaFromText(fs.readFileSync(root + '/packages/eventflow-core/genesis/genesis-kernel.md', 'utf8'));

const SCHEMA = `Concept: Individual: Rec
Concept: Individual: Ep
Concept: Individual: Settings
Concept: Individual: Obs
Attribute: Individual: t
: DataType: Numeric
Attribute: Individual: start
: DataType: Numeric
Attribute: Individual: w
: DataType: Numeric
Attribute: Individual: n
: DataType: Numeric
Attribute: Individual: any
: DataType: Boolean
Relation: Individual: first
: Range: Rec
Attribute: Individual: hasFirst
: DataType: Boolean
Attribute: Individual: v
: DataType: Numeric
Attribute: Individual: flag
: DataType: String
Relation: Individual: ref
: Range: Obs
Attribute: Individual: unable
: DataType: Boolean
Attribute: Individual: total
: DataType: Numeric
Settings: Model: SettingsModel
: Attribute: w
Rec: Model: RecModel
: Attribute: t
Obs: Model: ObsModel
: Attribute: v
: Attribute: flag
: Relation: ref
: Attribute: unable
:: Condition: IsDefined($$.ref)
:: SetValue: @.ref.flag == "unable"
: Attribute: total
:: Condition: IsDefined($$.unable)
:: SetValue: $$.unable == true ? undefined : $$.v + @.ref.v
Ep: Model: EpModel
: Attribute: start
: Attribute: n
:: SetValue: Count($($Model == "RecModel", t >= $.start, t <= $.start + @("S").w))
: Attribute: any
:: SetValue: Count($($Model == "RecModel", t >= $.start, t <= $.start + @("S").w)) > 0
: Relation: first
:: SetValue: First($($Model == "RecModel", t >= $.start, t <= $.start + @("S").w))
: Attribute: hasFirst
:: SetValue: IsDefined($$.first)
`;

function storage() {
  const s = new EventFlowStorage('architect');
  const ap = (text, mode) => { const r = s.commitSemanticBslFlowV1Packet(text, { genesisMeta: meta, mode }); if (!r.ok) throw new Error(JSON.stringify(r).slice(0, 600)); return r; };
  ap(SCHEMA, 'replay');
  return { s, ap, lbl: id => { const e = s.maybeById(id); return e ? e.value : id; } };
}

function causeOf({ s, lbl }, e) {
  return (e.cause || []).map(id => {
    const c = s.maybeById(id);
    if (!c) return id;
    const base = s.maybeById(c.base);
    return `${base ? lbl(base.id) : '?'}.${lbl(c.type)}=${lbl(c.value)}`;
  });
}

function e1b(withRec) {
  const x = storage();
  x.ap(`Settings: Individual: S\n: Model: SettingsModel\n: w: 5`, 'authoring');
  x.ap(`Ep: Individual: E1\n: Model: EpModel\n: start: 10`, 'authoring');
  x.ap(`Rec: Individual: r1\n: Model: RecModel\n: t: ${withRec ? 12 : 30}`, 'authoring');
  const ep = x.s.maybeByLabel('E1');
  console.log(`\nЕ1b: запись r1 ${withRec ? 'в окне (t=12, окно 10…15)' : 'вне окна (t=30, окно 10…15)'}`);
  for (const k of ['n', 'any', 'first', 'hasFirst']) {
    const ev = x.s.listEvents().filter(e => e.base === ep.id && x.lbl(e.type) === k && !x.s.isDeleted(e.id)).pop();
    if (!ev) { console.log(`  ${k.padEnd(9)} — события нет`); continue; }
    console.log(`  ${k.padEnd(9)} = ${String(x.lbl(ev.value)).padEnd(6)} Cause [${causeOf(x, ev).join(', ')}]`);
  }
}

function e5() {
  const x = storage();
  x.ap(`Obs: Individual: eye\n: Model: ObsModel\n: v: 4`, 'authoring');
  const r = x.ap(`Obs: Individual: motor\n: Model: ObsModel\n: v: 6\n: ref: eye`, 'authoring');
  const count = k => x.s.listEvents().filter(e => x.lbl(e.type) === k && !x.s.isDeleted(e.id)).length;
  console.log('\nЕ5: @.ref.flag == "unable" у записи без flag');
  console.log(`  commit: ok=${r.ok}; диагностик ${(r.diagnostics || []).length}; предупреждений ${(r.warnings || []).length}`);
  console.log(`  событий unable: ${count('unable')}, total: ${count('total')} (ожидалось по замыслу: unable=false, total=10)`);
}

e1b(true);
e1b(false);
e5();
