// Minimal example: an inference that limits its own grounds (document 16, M9).
//
//   node probe/cycle.cjs            — both model variants, scenarios S2, S3, S4
//   node probe/cycle.cjs S1 S4      — selected scenarios
//
// Schema without a subject domain. Individual Ep, records Rec with time t and flag bad:
//   grounds   = records with t ≥ start and (no endAt or t ≤ endAt)     ← endAt limits its own grounds
//   lastBad   = the last bad one among grounds
//   candidate = the first record among grounds after lastBad
//   endAt     = candidate, if the clock has passed hold since candidate
// Ring: endAt → grounds → lastBad → candidate → endAt.
//
// Variant A — endAt with Immutable (as AKI v2.8): a latch, the ring is broken, no revision.
// Variant B — endAt without Immutable, check in SetValue (⊥ revokes), plus a check of the hold window on raw records
//             (as the AKI v2.9 probe).
// Scenarios (hold = 2):
//   S1: r1 bad t=1, r2 good t=3, clock 6 → end 3; then r3 bad t=10 (after the window), clock 11.
//       Intent: the end stays 3, r3 is not a ground of the episode.
//   S2: the same up to end 3; then a late r4 bad t=4 (inside the window 3…5), clock 7.
//       Intent: the end is revoked.
//   S3 = S1, but episodes are born by a packet from a bad record (no open one and the last hold window has ended),
//       as caseLabel / openCase in AKI: r1 gives birth to E1, r3 to E2. Intent: E1 has end 3, E2 has ground r3.
//   S4 = S3, but the episode has a relation alt from a query NOT bounded on the right by the end (as caseBaselineObservation
//       in AKI), and the candidate branch depends on it. r3 is of kind b: after the end of E1 it falls into alt of E1.
//       Intent: E1 has end 3 and alt empty (r3 is someone else's record).
//
// Result (21 November, engine b36a4751): in S1–S3 both variants behave as intended — the ring by itself
// does not switch the state. In S4 variant B revokes the end (Delete with an empty Cause: the rule read only
// "no candidate"), the grounds of E1 open up, and r3 becomes a ground of two episodes. Variant A keeps end 3,
// but E1 has alt = r3 and candidate empty: the value is held only by the latch. The same in AKI v2.6–v2.8 (M9, Ye9).
// Fix in AKI v2.9: the grounds query is bounded by the boundary itself (caseBaselineObservation from creatinineEvidence).
'use strict';
const root = require('../replayer/boldsea-root.cjs').boldseaRoot();
const fs = require('fs');
const { EventFlowStorage } = require(root + '/packages/eventflow-core/dist/engine/storage');
const { loadGenesisMetaFromText } = require(root + '/packages/eventflow-bsl/dist');
const meta = loadGenesisMetaFromText(fs.readFileSync(root + '/packages/eventflow-core/genesis/genesis-kernel.md', 'utf8'));

const SCHEMA = `Concept: Individual: Rec
Concept: Individual: Ep
Concept: Individual: Tick
Attribute: Individual: t
: DataType: Numeric
Attribute: Individual: bad
: DataType: Boolean
Attribute: Individual: now
: DataType: Numeric
Attribute: Individual: start
: DataType: Numeric
Attribute: Individual: hold
: DataType: Numeric
Relation: Individual: grounds
: Range: Rec
: Multiple: 1
Attribute: Individual: lastBad
: DataType: Numeric
Attribute: Individual: candidate
: DataType: Numeric
Attribute: Individual: endAt
: DataType: Numeric
Attribute: Individual: label
: DataType: String
Attribute: Individual: kind
: DataType: String
Relation: Individual: alt
: Range: Rec
Attribute: Individual: open
: DataType: BSL
Attribute: Individual: error
: DataType: String
Rec: Model: RecModel
: Attribute: t
: Attribute: bad
: Attribute: kind
: Attribute: label
:: Condition: Count($($Base == "Ep", IsUndefined($$It.endAt) == true)) == 0 && Count($($Base == "Ep", endAt >= $.t - 2)) == 0
:: SetValue: $$.bad == true ? Concat("E", ToString(Count($($Base == "Ep")) + 1)) : undefined
: Attribute: open
:: Condition: IsDefined($$.label) && Count($($Base == "Ep", $Value == $.label)) == 0
:: Attribute: error
:: SetValue:
    Ep: Individual: $.label
    : Model: EpModel
    : start: $.t
    : hold: 2
Tick: Model: TickModel
: Attribute: now
`;
const EP_COMMON = `Ep: Model: EpModel
: Attribute: start
: Attribute: hold
: Relation: grounds
:: SetValue: $($Model == "RecModel", t >= $.start, IsUndefined($$.endAt) == true || t <= $$.endAt)
: Attribute: lastBad
:: SetValue: Last(OrderBy(Map(Filter(@.grounds, $$It.bad == true), $It.t), $It))
: Relation: alt
:: SetValue: MinBy($($Model == "RecModel", kind == "b", bad == true, t >= $.start), $It.t)
: Attribute: candidate
:: SetValue: IsDefined($$.alt) ? First(OrderBy(Map(Filter(@.grounds, $$It.kind == "b" && $It.t > $.lastBad), $It.t), $It)) : First(OrderBy(Map(Filter(@.grounds, $It.t > $.lastBad), $It.t), $It))
`;
const EP_A = EP_COMMON + `: Attribute: endAt
:: Condition: IsDefined($$.candidate) && @("Clock").now - $$.candidate >= $.hold
:: SetValue: $.candidate
:: Immutable: 1
`;
const EP_B = EP_COMMON + `: Attribute: endAt
:: SetValue: (IsDefined($$.candidate) && @("Clock").now - $$.candidate >= $.hold && Count($($Model == "RecModel", bad == true, t > $.candidate, t <= $.candidate + $.hold)) == 0) ? $.candidate : undefined
`;

function run(variant, scenario) {
  const s = new EventFlowStorage('cycle');
  const ap = (text, mode) => { const r = s.commitSemanticBslFlowV1Packet(text, { genesisMeta: meta, mode }); if (!r.ok) throw new Error(JSON.stringify(r).slice(0, 600)); };
  ap(SCHEMA + (variant === 'A' ? EP_A : EP_B), 'replay');
  const rec = (name, t, bad, kind = 'a') => ap(`Rec: Individual: ${name}\n: Model: RecModel\n: t: ${t}\n: bad: ${bad ? 1 : 0}\n: kind: ${kind}`, 'authoring');
  const clock = now => ap(`Tick: Individual: Clock\n: Model: TickModel\n: now: ${now}`, 'authoring');
  const lbl = id => { const e = s.maybeById(id); return e ? e.value : id; };
  const state = step => { for (const E of ['E1', 'E2']) if (s.maybeByLabel(E)) one(E, E === 'E1' ? step : ''); };
  const one = (E, step) => {
    const i = s.maybeByLabel(E);
    const o = {};
    for (const e of s.listEvents()) {
      if (e.base !== i.id) continue;
      const k = lbl(e.type);
      if (!['grounds', 'lastBad', 'candidate', 'endAt', 'alt'].includes(k)) continue;
      const v = k === 'grounds' || k === 'alt' ? lbl(e.value) : e.value;
      let mark = '';
      if (s.isDeleted(e.id)) {
        const del = s.listEvents().find(x => x.base === e.id && lbl(x.type) === 'Delete');
        mark = '✗' + (k === 'endAt' && del ? `(Cause ${(del.cause || []).length})` : '');
      }
      (o[k] = o[k] || []).push(v + mark);
    }
    const live = k => (o[k] || []).filter(v => !v.includes('✗'));
    console.log(`  ${step.padEnd(28)} ${E} endAt=${(live('endAt')[0] ?? '—').toString().padEnd(3)} candidate=${(live('candidate')[0] ?? '—').toString().padEnd(3)} lastBad=${(live('lastBad')[0] ?? '—').toString().padEnd(3)} alt=${(live('alt')[0] ?? '—').toString().padEnd(3)} grounds=[${live('grounds').join(',')}]   история endAt: ${(o.endAt || []).join(' | ') || '—'}`);
  };
  clock(0);
  rec('r1', 1, true); clock(2); state('r1 bad t=1, часы 2');
  rec('r2', 3, false); clock(4); state('r2 good t=3, часы 4');
  clock(6); state('часы 6');
  if (scenario === 'S4') { rec('r3', 10, true, 'b'); state('r3 bad t=10 вида b (после окна)'); clock(11); state('часы 11'); }
  else if (scenario === 'S1' || scenario === 'S3') { rec('r3', 10, true); state('r3 bad t=10 (после окна)'); clock(11); state('часы 11'); }
  else { rec('r4', 4, true); state('r4 bad t=4 (в окне, поздно)'); clock(7); state('часы 7'); }
}

for (const v of ['A', 'B']) for (const sc of (process.argv[2] ? process.argv.slice(2) : ['S2', 'S3', 'S4'])) {
  console.log(`\nвариант ${v} (${v === 'A' ? 'Immutable' : 'без Immutable, ⊥ отзывает'}), сценарий ${sc}`);
  try { run(v, sc); } catch (e) { console.log('  ОШИБКА', e.message); }
}
