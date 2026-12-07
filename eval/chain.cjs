#!/usr/bin/env node
// Dump of the "inference → records → rule" chain (Aa1, document 16, Sec. 4) from a replayer export.
//
//   node eval/chain.cjs <export.json> <individual> [property …] [--at ISO] [--depth N] [--width N] [--audit 1] [--json out.json]
//   node eval/chain.cjs <export.json> <record> --uses 1 [--at ISO]   — reverse walk: which inferences the record feeds
//
// Property — a name or a dotted path of a nested property (sepsisOnsetAt.sepsisRecognitionDelay); with no properties —
// all live engine inferences of the individual. --at — as-of-t view (like eval/slice.cjs); without it — end of run.
//
// Reading rules (document 16, Sec. 4):
//   1. Cause by property: an event in Cause points to a property, the grounds are its live (as of t) value.
//      If Cause holds an earlier event, it is marked "↻" with the earlier value. Exception — an Immutable inference:
//      its grounds are what existed at the time of inference, no substitution.
//   2. An engine inference with empty Cause — "from absence": base, model rule and commit time ("not there by this moment").
//   3. A nested property (base is an event) is shown via its parent: owner.parent.property.
// Rule — the model's Condition / SetValue lines by (model, property path), from the BSL files recorded in the run meta;
// RuleSource — by ruleRef "Model X / property". Cause holds no model events (D7), the rule is shown next to the inference.
// Engine inferences are expanded (depth --depth, repeats — "see above"); stream records are leaves.
// For a relation (value is an individual) the decisive grounds are the chosen individual; other candidates of the same kind
// read during selection (MinBy / MaxBy) are collapsed into one line. --audit shows the full Cause (document 02, Sec. 7).
// Target $birth — birth of the individual (heading): its Cause is the package event that created it.
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const flags = new Map();
const pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) flags.set(argv[i], argv[++i]);
  else pos.push(argv[i]);
}
const [file, target, ...want] = pos;
if (!file || !target) { console.error('need: export and individual'); process.exit(2); }
const maxDepth = Number(flags.get('--depth') || 3);
const width = Number(flags.get('--width') || 6);
const atArg = flags.get('--at');
const audit = flags.has('--audit');
const T = atArg ? Date.parse(atArg) : Infinity;

const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
const g = load(file);
const clockOf = raw.commits.map(c => (c.clock === null ? -Infinity : Date.parse(c.clock)));
const at = i => (i === null || i === undefined ? -Infinity : clockOf[i]);
const visible = e => e.commit === null || at(e.commit) <= T;
const liveAt = e => (T === Infinity ? !e.deleted
  : visible(e) && !(e.commit === null && e.deleted) && !(e.deletedAt !== null && e.deletedAt !== undefined && at(e.deletedAt) <= T));
const liveOf = (base, type) => g.hist(base, type).filter(liveAt);

// ---------- model rules from BSL ----------
const modelFiles = [raw.meta.model, ...((raw.meta.with || []).map(w => w.file))].filter(Boolean);
const rules = new Map(); // 'Model X' -> path -> { kind, note, lines: [] }
for (const f of modelFiles) {
  const p = path.resolve(ROOT, f);
  if (!fs.existsSync(p)) continue;
  let model = null, stack = [], note = null;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    if (/^\s*#/.test(line)) { const n = line.replace(/^\s*#\s?/, '').trim(); note = /^-{3,}/.test(n) ? null : note ? note + ' ' + n : n; continue; }   // consecutive lines are one comment
    const top = line.match(/^[A-Za-z][\w ]*: Model: (Model [\w ]+?)\s*$/);
    if (top) { model = top[1]; stack = []; note = null; continue; }
    if (/^[^:\s]/.test(line)) { model = null; note = null; continue; }
    if (!model) continue;
    const m = line.match(/^(:+) (Attribute|Relation): (\w+)/);
    const r = line.match(/^(:+) (Condition|SetValue|Immutable|Default|ValueCondition): ?(.*)$/);
    if (m) {
      const d = m[1].length;
      stack = stack.slice(0, d - 1);
      stack[d - 1] = m[3];
      const key = stack.join('.');
      let mm = rules.get(model);
      if (!mm) rules.set(model, (mm = new Map()));
      if (!mm.has(key)) mm.set(key, { kind: m[2], note, lines: [], immutable: false, depth: d });
      note = null;
    } else if (r) {
      const d = r[1].length - 1; // rule of a property at depth d
      const key = stack.slice(0, d).join('.');
      const x = rules.get(model) && rules.get(model).get(key);
      if (!x || x.depth !== d) continue;
      if (r[2] === 'Immutable') x.immutable = true;
      else x.lines.push(`${r[2]}: ${r[3].replace(/\s+#.*$/, '').trim() || '(блок)'}`);
    }
  }
}
const ruleOf = (model, key) => rules.get(model) && rules.get(model).get(key);

// RuleSource by ruleRef
const ruleSources = new Map();
for (const id of g.ofModel('Model RuleSource')) {
  const ref = g.cur(id, 'ruleRef');
  if (ref) ruleSources.set(ref.trim(), { id, guideline: g.cur(id, 'guideline'), section: g.cur(id, 'section'), version: g.cur(id, 'ruleVersion') });
}

// ---------- display ----------
const isEvent = id => typeof id === 'string' && id.startsWith('#');
// rule 3: nested property — via its parent
function where(e) {
  const keys = [e.type];
  let b = e.base, model = e.model;
  while (isEvent(b)) {
    const p = g.byId.get(b);
    if (!p) break;
    keys.unshift(p.type);
    b = p.base;
    model = p.model;
  }
  return { owner: b, key: keys.join('.'), model };
}
const when = i => (at(i) === -Infinity ? 'до потока' : new Date(at(i)).toISOString().slice(0, 16).replace('T', ' '));
const isoLike = v => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(v));
function fmt(type, v) {
  if (v === undefined) return '—';
  if (isoLike(v)) return String(v).slice(0, 16).replace('T', ' ');
  if (/Delay$|delay$/.test(type) && /^-?\d+(\.\d+)?$/.test(v)) return `${v} с (${(Number(v) / 3600).toFixed(1)} ч)`;
  const s = String(v).replace(/\s+/g, ' ');
  return s.length > 60 ? s.slice(0, 57) + '…' : s;
}
// short description of a record individual (relation value)
function brief(id) {
  const ind = g.byId.get(id);
  if (!ind || ind.type !== 'Individual') return null;
  const parts = [ind.model.replace(/^Model /, '')];
  for (const k of ['observedAt', 'startedAt', 'onsetAt', 'value', 'result', 'drug', 'flag']) {
    const v = liveOf(id, k).pop();
    if (v) parts.push(`${k} ${fmt(k, v.value)}`);
  }
  const cid = liveOf(id, 'availableAt').pop();
  if (cid) parts.push(`доступно ${fmt('availableAt', cid.value)}`);
  return parts.join(', ');
}
function showValue(e) {
  const b = brief(e.value);
  return b ? `${e.value} (${b})` : fmt(e.type, e.value);
}

const out = [];
const json = [];
const seen = new Set();
function node(e, depth, prefix, viaStale) {
  const w = e.type === 'Individual' ? { owner: e.id, key: '$birth', model: e.model } : where(e);
  const r = ruleOf(w.model, w.key);
  const imm = r && r.immutable;
  const head = e.type === 'Individual' ? `${e.id}: рождение (${e.base})` : `${w.owner}.${w.key} = ${showValue(e)}`;
  const tags = [w.model.replace(/^Model /, ''), e.actor, `известно ${when(e.commit)}`];
  if (imm) tags.push('Immutable');
  const rec = { id: e.id, owner: w.owner, property: w.key, value: e.value, model: w.model, actor: e.actor, knownAt: when(e.commit), immutable: !!imm, causes: [] };
  const again = seen.has(e.id) && e.actor === 'engine';
  out.push(`${prefix}${head}  [${tags.join('; ')}]${viaStale || ''}${again ? '  (см. выше)' : ''}`);
  if (again) return rec;
  seen.add(e.id);
  const pad = prefix.replace(/[├└]─ $/, m => (m[0] === '├' ? '│  ' : '   '));
  if (e.actor === 'engine') {
    if (r) {
      if (r.note) out.push(`${pad}   # ${r.note}`);
      for (const l of r.lines) out.push(`${pad}   ⟦${w.model} / ${w.key}⟧ ${l.length > 150 ? l.slice(0, 147) + '…' : l}`);
      rec.rule = r.lines;
    }
    const rs = ruleSources.get(`${w.model} / ${w.key}`);
    if (rs) { out.push(`${pad}   RuleSource ${rs.id}: ${rs.guideline}, ${rs.section}; ruleVersion ${rs.version}`); rec.ruleSource = rs; }
    if (!e.cause.length) {
      // rule 2
      out.push(`${pad}   ∅ из отсутствия: база ${w.owner}, правило ${w.model} / ${w.key}, к ${when(e.commit)} искомого не было`);
      rec.fromAbsence = true;
      return rec;
    }
  }
  if (depth >= maxDepth || (e.actor !== 'engine' && !(depth === 0 && e.type === 'Individual'))) return rec;
  // rule 1: Cause by property → value live as of t (except an Immutable inference)
  // by property: a Multiple property in Cause is several events; on substitution the whole live set is taken
  const byProp = new Map(); // base|type -> [event from Cause]
  for (const cid of e.cause) {
    const c = g.byId.get(cid);
    if (!c) continue;
    const k = c.base + '|' + c.type;
    if (!byProp.has(k)) byProp.set(k, []);
    byProp.get(k).push(c);
  }
  const groups = new Map(); // owner -> [{shown, stale, key}]
  for (const cited of byProp.values()) {
    const c = cited[0];
    const staleOnes = imm ? [] : cited.filter(x => !liveAt(x));
    const shown = staleOnes.length ? liveOf(c.base, c.type) : cited;
    const cw = where(c);
    let a = groups.get(cw.owner);
    if (!a) groups.set(cw.owner, (a = []));
    a.push({ shown, stale: staleOnes.length ? staleOnes : null, key: cw.key });
  }
  // relation: the decisive one is the chosen individual; other candidates read during selection — one line (except --audit)
  const isRel = !!g.byId.get(e.value) && g.byId.get(e.value).type === 'Individual' && e.value !== w.owner;
  const cand = [];
  if (isRel && !audit) for (const o of [...groups.keys()]) {
    if (o === w.owner || o === e.value || isEvent(o)) continue;
    const io = g.byId.get(o);
    if (io && io.type === 'Individual' && io.model === g.byId.get(e.value).model) { cand.push(o); groups.delete(o); }
  }
  if (cand.length) groups.set(`прочитаны при отборе ещё ${cand.length}`, [{ shown: [], stale: null, key: cand.slice(0, width).join(', ') + (cand.length > width ? ', …' : ''), candidates: true }]);
  const gl = [...groups.entries()];
  gl.forEach(([owner, items], gi) => {
    const lastG = gi === gl.length - 1;
    const gp = pad + (lastG ? '   └─ ' : '   ├─ ');
    const sub = pad + (lastG ? '      ' : '   │  ');
    const derived = items.filter(x => x.shown.some(s => s.actor === 'engine'));
    const leaves = items.filter(x => !derived.includes(x));
    const vals = a => a.map(z => fmt(z.type, z.value)).join(' | ');
    const leafText = leaves.slice(0, width).map(x => x.candidates ? x.key : (x.shown.length ? `${x.key}=${vals(x.shown.slice(0, width))}${x.shown.length > width ? ` | … (${x.shown.length})` : ''}` : `${x.key}: отозвано, действующего нет`)
      + (x.stale ? ` ↻(в Cause ${vals(x.stale)})` : '')).join(', ');
    const more = leaves.length > width ? ` … ещё ${leaves.length - width}` : '';
    const b = isEvent(owner) || !g.byId.has(owner) ? null : brief(owner);
    out.push(`${gp}${owner}${b ? ` (${b})` : ''}${leafText ? ': ' + leafText + more : ''}`);
    for (const x of leaves.filter(z => !z.candidates)) rec.causes.push({ owner, property: x.key, values: x.shown.map(z => z.value), stale: x.stale ? x.stale.map(z => z.value) : undefined });
    const dshow = derived.slice(0, width);
    dshow.forEach((x, i) => {
      const lp = sub + (i === dshow.length - 1 && derived.length <= width ? '└─ ' : '├─ ');
      const last = x.shown[x.shown.length - 1];
      const multi = x.shown.length > 1 ? `  (всего значений ${x.shown.length}: ${vals(x.shown.slice(0, width))}${x.shown.length > width ? ' | …' : ''})` : '';
      const st = x.stale ? `  ↻ в Cause прежнее: ${vals(x.stale)} (известно ${when(x.stale[0].commit)}, заменено ${x.stale[0].deletedAt === null ? '—' : when(x.stale[0].deletedAt)})` : '';
      rec.causes.push(node(last, depth + 1, lp, multi + st));
    });
    if (derived.length > width) out.push(`${sub}└─ … ещё выводов: ${derived.length - width}`);
  });
  return rec;
}

// ---------- targets ----------
const ind = g.byId.get(target);
if (!ind || !liveAt(ind)) { console.error(atArg && ind ? `at ${atArg} individual ${target} does not exist yet` : `no individual ${target}`); process.exit(1); }
const props = g.props.get(target) || new Map();
const roots = [];
function resolve(key) {
  if (key === '$birth') return [ind];
  const parts = key.split('.');
  let es = liveOf(target, parts[0]);
  for (const k of parts.slice(1)) es = es.flatMap(p => liveOf(p.id, k));
  return es;
}
if (flags.has('--uses')) {
  // reverse walk: which live engine inferences (of any model) rely on record target as a value
  console.log(`# на что работает ${target} (${ind.model}${brief(target) ? '; ' + brief(target) : ''}); ${atArg ? `известно к ${atArg}` : 'конец прогона'}`);
  const by = new Map();
  for (const e of g.events) {
    if (e.actor !== 'engine' || e.value !== target || !liveAt(e)) continue;
    const w = where(e);
    const k = w.model;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(`${w.owner}.${w.key} (известно ${when(e.commit)})`);
  }
  const own = [...props.entries()].filter(([, a]) => a.some(e => e.actor === 'engine' && liveAt(e)));
  const ownBy = new Map();
  for (const [k, a] of own) { const e = a.filter(liveAt).pop(); const m = e.model; if (!ownBy.has(m)) ownBy.set(m, []); ownBy.get(m).push(`${k}=${fmt(k, e.value)}`); }
  console.log('выводы на самой записи:');
  for (const [m, a] of ownBy) console.log(`  ${m}: ${a.join(', ')}`);
  console.log('выводы других индивидов, где запись — значение:');
  for (const [m, a] of by) console.log(`  ${m}: ${a.length}\n    ${a.slice(0, width).join('\n    ')}${a.length > width ? `\n    … ещё ${a.length - width}` : ''}`);
  process.exit(0);
}
const keys = want.length ? want : [...props.keys()].filter(k => liveOf(target, k).some(e => e.actor === 'engine'));
console.log(`# цепочка ${target} (${ind.model}); прогон ${raw.meta.label}, движок ${raw.meta.engineCommit}; ${atArg ? `известно к ${atArg}` : 'конец прогона'}`);
for (const k of keys) {
  const es = resolve(k);
  if (!es.length) { out.push(`${target}.${k}: ${atArg ? 'к t ' : ''}значения нет`); continue; }
  for (const e of es.slice(-1)) { seen.clear(); roots.push(node(e, 0, '')); out.push(''); }
}
console.log(out.join('\n'));
if (flags.get('--json')) fs.writeFileSync(flags.get('--json'), JSON.stringify({ meta: { file, target, at: atArg || null, depth: maxDepth }, chains: roots }, null, 1));
