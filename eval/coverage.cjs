#!/usr/bin/env node
// Post-run checks on a finished package (document 21, Sec. 4; document 22, T2):
//   1) coverage report — for each rule with SetValue: for how many patients and individuals it produced a value,
//      how many values were written and how many are live at the end; rules with no value at all (F2 of report 08: GCS);
//   2) revocations — deletions of computed values by the engine: empty Cause; Cause only of input clearing events;
//      for "clearing only" the clearing chain is traced to facts (data record, clock, computed value) —
//      a revocation without such a root is a "lost input" (S4 of document 20).
//
//   node eval/coverage.cjs <export dir> [<dir> …] [--json <file>]
'use strict';
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const dirs = []; let jsonOut = null;
for (let i = 0; i < argv.length; i++) { if (argv[i] === '--json') jsonOut = argv[++i]; else dirs.push(argv[i]); }
if (!dirs.length) { console.error('usage: coverage.cjs <export dir> … [--json <file>]'); process.exit(2); }

const isId = v => typeof v === 'string' && v.startsWith('#');

// rules: "model | property path" → SetValue text; nested property path — via parent (stage.basis)
function rulesOf(x, by) {
  const rules = new Map();
  const defPath = d => {
    const p = by.get(d.base);
    if (p && (p.type === 'Attribute' || p.type === 'Relation')) { const r = defPath(p); return r && { model: r.model, path: r.path + '.' + d.value }; }
    return /^Model /.test(d.base) ? { model: d.base, path: d.value } : null;
  };
  for (const e of x.events) {
    if (e.type !== 'SetValue' || e.deleted) continue;
    const d = by.get(e.base);
    if (!d || !(d.type === 'Attribute' || d.type === 'Relation')) continue;
    const r = defPath(d);
    if (r) rules.set(`${r.model} | ${r.path}`, { model: r.model, path: r.path, kind: d.type, setValue: String(e.value) });
  }
  return rules;
}

function scanDir(dir) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'manifest.json').sort();
  let rules = null;
  const cov = new Map();       // rule key → { patients:Set, inds:Set, events, live }
  const rev = { total: 0, byProp: {}, emptyCause: [], onlyCleanup: 0, onlyCleanupByProp: {}, mixed: 0,
    roots: {}, unrooted: [], nonEngine: 0, examples: [] };
  const bump = (m, k, n = 1) => { m[k] = (m[k] || 0) + n; };
  for (const f of files) {
    const x = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const pid = path.basename(f, '.json');
    const by = new Map(x.events.map(e => [e.id, e]));
    if (!rules) rules = rulesOf(x, by);
    // path of a computed value: via the parent value if the base is an event
    const memo = new Map();
    const vpath = e => {
      if (memo.has(e.id)) return memo.get(e.id);
      let r;
      if (isId(e.base) && by.has(e.base) && by.get(e.base).type !== 'Individual') { const p = by.get(e.base); const q = vpath(p); r = { root: q.root, path: q.path + '.' + e.type }; }
      else r = { root: e.base, path: e.type };
      memo.set(e.id, r); return r;
    };
    for (const e of x.events) {
      if (e.commit === null || e.actor !== 'engine' || e.type === 'Delete') continue;
      const p = vpath(e);
      const k = `${e.model} | ${p.path}`;
      if (!cov.has(k)) cov.set(k, { patients: new Set(), inds: new Set(), events: 0, live: 0 });
      const c = cov.get(k);
      c.patients.add(pid); c.inds.add(pid + '/' + p.root); c.events++; if (!e.deleted) c.live++;
    }
    // revocations: Delete event over a computed value
    const isDel = id => by.has(id) && by.get(id).type === 'Delete';
    for (const d of x.events) {
      if (d.type !== 'Delete' || d.commit === null) continue;
      const t = by.get(d.base);
      if (!t || t.actor !== 'engine' || t.type === 'Individual') { if (t && t.actor !== 'engine') rev.nonEngine++; continue; }
      const prop = `${t.model} | ${vpath(t).path}`;
      rev.total++; bump(rev.byProp, prop);
      const cause = d.cause || [];
      if (!cause.length) { rev.emptyCause.push({ patient: pid, prop, commit: d.commit }); continue; }
      if (!cause.every(isDel)) { rev.mixed++; continue; }
      rev.onlyCleanup++; bump(rev.onlyCleanupByProp, prop);
      // roots of the clearing chain: first non-clearing events; clearing with empty Cause — no root
      const roots = new Set(); let dangling = false; const seen = new Set(); const stack = [...cause];
      while (stack.length) {
        const id = stack.pop(); if (seen.has(id)) continue; seen.add(id);
        const ev = by.get(id);
        if (!ev) { dangling = true; continue; }
        if (ev.type === 'Delete') { if (!(ev.cause || []).length) dangling = true; stack.push(...ev.cause); continue; }
        roots.add(ev.actor === 'engine' ? 'вычисленное значение' : ev.actor === 'clock' ? 'часы' : `запись (${ev.actor})`);
      }
      if (dangling || !roots.size) rev.unrooted.push({ patient: pid, prop, commit: d.commit });
      for (const r of roots) bump(rev.roots, r);
      if (rev.examples.length < 5) rev.examples.push({ patient: pid, prop, commit: d.commit, causes: cause.map(id => { const c = by.get(by.get(id).base); return c ? `${c.model} | ${vpath(c).path}` : '?'; }) });
    }
  }
  return { dir, patients: files.length, rules, cov, rev };
}

const out = [];
const allRules = new Map();
const results = dirs.map(scanDir);
for (const r of results) for (const [k, v] of r.rules) allRules.set(k, v);
const top = (m, n = 12) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join('; ') || '—';
for (const r of results) {
  const rows = [...r.rules.keys()].sort().map(k => { const c = r.cov.get(k); return { rule: k, patients: c ? c.patients.size : 0, individuals: c ? c.inds.size : 0, events: c ? c.events : 0, live: c ? c.live : 0 }; });
  const zero = rows.filter(x => !x.events).map(x => x.rule);
  const noRule = [...r.cov.keys()].filter(k => !allRules.has(k)).sort();
  console.log(`\n${r.dir}: пациентов ${r.patients}; правил с SetValue ${r.rules.size}`);
  console.log(`  без единого значения: ${zero.length}${zero.length ? '\n    ' + zero.join('\n    ') : ''}`);
  const live0 = rows.filter(x => x.events && !x.live).map(x => `${x.rule} (записано ${x.events})`);
  console.log(`  значения были, в конце не действует ни одно: ${live0.length}${live0.length ? '\n    ' + live0.join('\n    ') : ''}`);
  if (noRule.length) console.log(`  вычисленные значения без найденного правила: ${noRule.join(', ')}`);
  const v = r.rev;
  console.log(`  отзывы вычисленных значений: ${v.total}; Cause пустой: ${v.emptyCause.length}; только очистки входов: ${v.onlyCleanup}; смешанный: ${v.mixed}; удалений записей данных: ${v.nonEngine}`);
  console.log(`    по свойствам: ${top(v.byProp)}`);
  console.log(`    «только очистки» по свойствам: ${top(v.onlyCleanupByProp)}`);
  console.log(`    корни цепочек очисток: ${top(v.roots)}; без корня: ${v.unrooted.length}`);
  for (const e of v.emptyCause.slice(0, 10)) console.log(`    пустой Cause: ${e.patient} ${e.prop} коммит ${e.commit}`);
  for (const e of v.unrooted.slice(0, 10)) console.log(`    без корня: ${e.patient} ${e.prop} коммит ${e.commit}`);
  out.push({ dir: r.dir, patients: r.patients, rules: r.rules.size, coverage: rows, zero, liveZero: live0, noRule,
    revocations: { total: v.total, emptyCause: v.emptyCause, onlyCleanup: v.onlyCleanup, mixed: v.mixed, nonEngine: v.nonEngine,
      byProp: v.byProp, onlyCleanupByProp: v.onlyCleanupByProp, roots: v.roots, unrooted: v.unrooted, examples: v.examples } });
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1) + '\n');
