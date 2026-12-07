// Final state of a replayer export by keys "individual | property" — shared by compare.cjs and fingerprint.cjs.
// Key of a nested property — via the parent event ("… | stage=2 | basis").
// final   — the last non-deleted value per key;
// hist    — the set of values the property took;
// counts  — number of events per property; types — property type per key.
// The clock (Sim Clock), application definitions and initial values are excluded.
'use strict';
const fs = require('fs');

// ignoreModels — events of these models are excluded (a neighbouring model in the non-interference check, document 14, R0)
function state(file, ignore = new Set(), ignoreModels = new Set()) {
  const x = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byId = new Map(x.events.map(e => [e.id, e]));
  const appCommits = new Set(x.commits.filter(c => c.label === 'app' || c.label === 'init').map(c => c.index));
  const memo = new Map();
  const key = e => {
    if (memo.has(e.id)) return memo.get(e.id);
    let k;
    if (typeof e.base === 'string' && e.base.startsWith('#') && byId.has(e.base)) {
      const p = byId.get(e.base);
      k = `${key(p)}=${p.value} | ${e.type}`;
    } else k = `${e.base} | ${e.type}`;
    memo.set(e.id, k);
    return k;
  };
  const final = new Map(), hist = new Map(), counts = new Map(), types = new Map();
  for (const e of x.events) {
    if (e.commit === null || appCommits.has(e.commit)) continue;
    if (e.base === 'Sim Clock' || ignore.has(e.type) || ignoreModels.has(e.model)) continue;
    const k = key(e);
    if (k.startsWith('Sim Clock')) continue;
    counts.set(e.type, (counts.get(e.type) || 0) + 1);
    types.set(k, e.type);
    const v = JSON.stringify(e.value);
    if (!hist.has(k)) hist.set(k, new Set());
    hist.get(k).add(v);
    if (!e.deleted) final.set(k, v);
  }
  return { final, hist, counts, types, meta: x.meta, wallMs: x.meta.wallMs, events: x.meta.events, summary: x.summary };
}

function patients(dir) {
  return fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'manifest.json' && f !== 'fingerprint.json').map(f => f.slice(0, -5));
}

module.exports = { state, patients };
