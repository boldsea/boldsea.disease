// Reading a replayer export (replayer/replay.cjs) for stage-one checks (document 12).
// Export: { meta, summary, commits, rejections, futureViolations, events[] };
// event: id, base, type, value, actor, model, cause[], deleted, commit.
// Individual — event with type = Individual (id = label, base = concept); property — event with base = individual label;
// nested property — base = id of the parent event. deleted = value replaced or revoked (history).
'use strict';
const fs = require('fs');
const path = require('path');

function exportsIn(dir) {
  return fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'manifest.json').sort().map(f => path.join(dir, f));
}

function load(file) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byId = new Map();
  const props = new Map(); // base -> type -> [event] in write order
  const individuals = [];
  for (const e of d.events) {
    byId.set(e.id, e);
    if (e.type === 'Individual') { individuals.push(e); continue; }
    let m = props.get(e.base);
    if (!m) props.set(e.base, (m = new Map()));
    let a = m.get(e.type);
    if (!a) m.set(e.type, (a = []));
    a.push(e);
  }
  for (const m of props.values()) for (const a of m.values()) a.sort((x, y) => x.commit - y.commit);
  const g = {
    file, meta: d.meta, summary: d.summary, rejections: d.rejections, futureViolations: d.futureViolations,
    events: d.events, byId, props, individuals,
    patient: d.meta && d.meta.patient,
    // all events of a property (with history)
    hist: (base, type) => (props.get(base) && props.get(base).get(type)) || [],
    // live events of a property
    live: (base, type) => g.hist(base, type).filter(e => !e.deleted),
    // live value (latest), undefined — none
    cur: (base, type) => { const a = g.live(base, type); return a.length ? a[a.length - 1].value : undefined; },
    // live values of a Multiple property
    all: (base, type) => g.live(base, type).map(e => e.value),
    of: concept => individuals.filter(e => e.base === concept && !e.deleted).map(e => e.id),
    ofModel: model => individuals.filter(e => e.model === model && !e.deleted).map(e => e.id),
  };
  return g;
}

// Closure by Cause: all events that event id depends on (excluding itself).
function closure(g, id) {
  const seen = new Set(), stack = [...((g.byId.get(id) || {}).cause || [])];
  while (stack.length) {
    const c = stack.pop();
    if (seen.has(c)) continue;
    seen.add(c);
    const e = g.byId.get(c);
    if (e) for (const x of e.cause) if (!seen.has(x)) stack.push(x);
  }
  return seen;
}

const ms = s => (s === undefined ? undefined : Date.parse(s));
const num = s => (s === undefined ? undefined : Number(s));

// Counter with examples: inc(key, example)
function tally(limit = 3) {
  const m = new Map();
  return {
    inc(k, ex, by = 1) { let x = m.get(k); if (!x) m.set(k, (x = { n: 0, ex: [] })); x.n += by; if (ex !== undefined && x.ex.length < limit) x.ex.push(ex); },
    get size() { return m.size; },
    total() { let s = 0; for (const x of m.values()) s += x.n; return s; },
    entries() { return [...m.entries()].sort((a, b) => b[1].n - a[1].n); },
    print(title, indent = '  ') {
      console.log(title + (m.size ? '' : ' — нет'));
      for (const [k, x] of this.entries()) console.log(`${indent}${k}: ${x.n}${x.ex.length ? '  напр. ' + x.ex.join(', ') : ''}`);
    },
  };
}

// Model profile (eval/profiles/*.cjs): model vocabulary for the shared checks. The --profile <file> argument is removed from argv;
// default — the AKI model profile.
function profileFromArgs(argv) {
  const i = argv.indexOf('--profile');
  const file = i < 0 ? path.join(__dirname, 'profiles', 'aki.cjs') : path.resolve(argv[i + 1]);
  const rest = i < 0 ? argv : [...argv.slice(0, i), ...argv.slice(i + 2)];
  return { profile: require(file), rest };
}

module.exports = { exportsIn, load, closure, ms, num, tally, profileFromArgs };
