#!/usr/bin/env node
// Independent check of the replayer export (plan, step 1, gate V1): "no future" and run integrity.
// Does not trust the replayer's futureViolations counter — checks the events themselves and, if given, the source stream.
//
//   node replayer/check-export.cjs <run folder> [--stream stream.jsonl]
//
// Checks:
//   F1  every data record is fed when the clock ≥ its availableAt (by the availableAt event in the graph)
//   F2  the same by the source stream: the n-th record with a given id is the n-th feed record with that label (catches updates too)
//   F3  the clock is monotonic; all feed and clock records are accepted; no rejected records
//   F4  every data event has actor feed, inferences have engine; no event refers in Cause to an event from a later record
'use strict';
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
if (!dir) { console.error('specify the run folder'); process.exit(2); }
const si = process.argv.indexOf('--stream');
const stream = si > 0 ? fs.readFileSync(process.argv[si + 1], 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : null;
const oracle = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).oracle; } catch (_) { return false; } })();

let bad = 0, checked = 0;
const report = (pid, code, msg) => { bad++; console.log(`${pid}\t${code}\t${msg}`); };

for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'manifest.json').sort()) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const pid = r.meta.patient;
  checked++;
  const commits = r.commits;
  const byId = new Map(r.events.map(e => [e.id, e]));

  // F3
  let last = null;
  for (const c of commits) {
    if (c.actor === 'clock' && c.label === 'tick') { if (last !== null && c.clock <= last && c.ok) report(pid, 'F3', `часы не монотонны в записи ${c.index}`); if (c.ok) last = c.clock; }
    if ((c.actor === 'feed' || c.actor === 'clock') && !c.ok) report(pid, 'F3', `запись ${c.index} (${c.label}) отклонена`);
  }
  if (r.rejections.length) report(pid, 'F3', `отклонено записей: ${r.rejections.length}`);

  // F1: by the availableAt event in the graph (in the oracle run — what was fed)
  for (const e of r.events) {
    if (e.type !== 'availableAt' || e.actor !== 'feed') continue;
    const c = commits[e.commit];
    if (!c || c.clock === null) { report(pid, 'F1', `${e.base}: запись без часов`); continue; }
    if (c.clock < e.value) report(pid, 'F1', `${e.base}: подано при часах ${c.clock}, доступно ${e.value}`);
  }

  // F2: by the source stream
  if (stream) {
    const recs = stream.filter(x => x.patient === pid && x.model !== 'Model Patient');
    const feedCommits = new Map();
    for (const c of commits) if (c.actor === 'feed' && c.label !== pid) { if (!feedCommits.has(c.label)) feedCommits.set(c.label, []); feedCommits.get(c.label).push(c); }
    const perId = new Map();
    for (const x of recs) { if (!perId.has(x.id)) perId.set(x.id, []); perId.get(x.id).push(x); }
    for (const [id, xs] of perId) {
      const cs = feedCommits.get(id) || [];
      if (cs.length !== xs.length) { report(pid, 'F2', `${id}: записей в потоке ${xs.length}, подано ${cs.length}`); continue; }
      const sorted = [...xs].sort((a, b) => a.availableAt < b.availableAt ? -1 : 1);
      sorted.forEach((x, i) => {
        const due = oracle ? (x.observedAt || x.startedAt || x.endedAt || x.availableAt) : x.availableAt;
        if (cs[i].clock < due) report(pid, 'F2', `${id} #${i + 1}: подано при часах ${cs[i].clock}, доступно ${due}`);
      });
    }
  }

  // F4
  for (const e of r.events) {
    const c = e.commit === null ? null : commits[e.commit];
    if (!c || c.mode !== 'authoring') continue;
    if (c.actor === 'feed' && e.actor !== 'feed' && e.actor !== 'engine') report(pid, 'F4', `${e.id}: актор ${e.actor} в записи feed`);
    for (const cid of e.cause) { const ce = byId.get(cid); if (ce && ce.commit !== null && ce.commit > e.commit) report(pid, 'F4', `${e.base}.${e.type}: причина из более поздней записи`); }
  }
}
console.log(`проверено пациентов: ${checked}; нарушений: ${bad}`);
process.exit(bad ? 1 : 0);
