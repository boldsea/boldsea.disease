#!/usr/bin/env node
// Replayer of the PoC "AKI course" (T1, T2): canonical JSONL stream → boldsea graph per patient → JSON export.
// In-memory eventflow-core engine, as in the step 0 probes (document 02, Sec. 6; document 04, D1).
//
//   node replayer/replay.cjs --stream replayer/sample/stream.jsonl --out out/run1 [options]
//
// Options:
//   --model <file>      application (replay)                default model/aki-course.bsl
//   --init <file>       initial values (replay)              default model/aki-init.bsl
//   --with <file>       one more model (replay) as a separate packet after the application, before init; may repeat
//                       (plurality: models on one graph and the same observations — document 14, R0)
//   --set k=v[,k=v]     override AKI Settings parameters (e.g. baselinePolicy=withPreAdmission)
//   --oracle            oracle run: availableAt := observedAt (startedAt)
//   --tick <sec>        clock tick step                      default 3600
//   --tail <sec>        ticks after discharge (or the last record)  default resolutionHold from init, else 172800
//   --ticks-from <x>    admission — regular ticks only from admission (default): before admission the clock
//                       is set only to the availability times of records, since there are no cases or urine output there;
//                       first — from the earliest record (behaviour before 6 November 2026: up to a year of hourly history ticks)
//   --patients A,B      only these patients
//   --cuts <file.json>  runs of the stream cut at t: [{name, patient, until}] — records with availability ≤ until,
//                       clock up to until; export <name>.json (slice "known by t", document 14, K4)
//   --jobs N            in parallel in N processes            default 1; tasks are handed out from a shared queue,
//                       the longest (by number of records) first
//   --label <text>      run label in the metadata (model version, iteration)
//   --exact-end         last tick exactly at the end of the run (discharge + tail): the final clock does not depend on
//                       when the last record arrived (permuted run, document 21, Sec. 4)
//   --allow-stale-dist  run on a stale engine build (see below); the reason is written to the metadata (engineStale)
//
// Engine build (document 22, T6). The metadata records the commit dist was built from — the last commit that changed
// the package sources (src, genesis, package.json, tsconfig.json), not HEAD of boldsea.loc: after the build it receives
// documentation and frontend commits. HEAD is recorded separately (engineHead). The replayer refuses to run if
// the eventflow-core or eventflow-bsl sources changed after their dist was built — by a commit later than the build time or
// by an uncommitted edit; then rebuild (npm run build in the package) or pass --allow-stale-dist explicitly.
//
// The record field arriveAt (optional) is the feed time instead of availableAt; it does not go into the packet. It is written by
// eval/permute.cjs: the same facts arrive in a different order (not before their availability).
//
// Environment: BOLDSEA_ROOT — root of boldsea.loc with the package builds (default: boldsea.loc next to the project
// or one of its ancestors, including from a worktree in .claude/worktrees/; see boldsea-root.cjs).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');

const PROJECT = path.resolve(__dirname, '..');
const ROOT = require('./boldsea-root.cjs').boldseaRoot(PROJECT);

// ---------- arguments ----------
function parseArgs(argv) {
  const a = { model: path.join(PROJECT, 'model/aki-course.bsl'), init: path.join(PROJECT, 'model/aki-init.bsl'),
    tick: 3600, jobs: 1, oracle: false, set: {}, label: '', ticksFrom: 'admission', with: [], exactEnd: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => argv[++i];
    if (k === '--stream') a.stream = v();
    else if (k === '--out') a.out = v();
    else if (k === '--model') a.model = v();
    else if (k === '--init') a.init = v();
    else if (k === '--with') a.with.push(v());
    else if (k === '--oracle') a.oracle = true;
    else if (k === '--exact-end') a.exactEnd = true;
    else if (k === '--allow-stale-dist') a.allowStaleDist = true;
    else if (k === '--tick') a.tick = +v();
    else if (k === '--tail') a.tail = +v();
    else if (k === '--ticks-from') a.ticksFrom = v();
    else if (k === '--jobs') a.jobs = +v();
    else if (k === '--label') a.label = v();
    else if (k === '--patients') a.patients = v().split(',');
    else if (k === '--cuts') a.cuts = JSON.parse(fs.readFileSync(v(), 'utf8'));
    else if (k === '--task-names') a.taskNames = v().split(',');
    else if (k === '--set') for (const kv of v().split(',')) { const [p, x] = kv.split('='); a.set[p.trim()] = x.trim(); }
    else if (k === '--worker') a.worker = true;
    else throw new Error('unknown argument ' + k);
  }
  if (!a.stream || !a.out) throw new Error('--stream and --out are required');
  return a;
}

// ---------- stream ----------
function readStream(file) {
  const recs = [];
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, n) => {
    if (!line.trim()) return;
    try { recs.push(JSON.parse(line)); } catch (e) { throw new Error(`${file}:${n + 1}: ${e.message}`); }
  });
  return recs;
}
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ms = s => Date.parse(s);
const iso = t => new Date(t).toISOString();

// The order of packet lines is the adapter contract (document 02, Sec. 3; D3).
// Adapter version 3 fields (specimen … resultAt — sepsis records, document 14, R1) come before value; AKI records lack them,
// so AKI packets do not change.
// age, sex — patient data; icdVersion, code — diagnosis (AKI v2.15); baselineImputed is no longer fed: the model computes it
const FIELD_ORDER = ['patient', 'admittedAt', 'dischargedAt', 'age', 'sex', 'observedAt', 'availableAt',
  'setting', 'sourceRef', 'icdVersion', 'code', 'drug', 'startedAt', 'endedAt', 'specimen', 'route', 'unit', 'flag', 'result', 'organism', 'resultAt', 'value'];
const TIME_FIELDS = ['admittedAt', 'dischargedAt', 'observedAt', 'availableAt', 'arriveAt', 'startedAt', 'endedAt', 'resultAt'];
const IMMUTABLE_ON_UPDATE = new Set(['patient', 'observedAt', 'availableAt', 'admittedAt', 'startedAt', 'value', 'age', 'sex', 'icdVersion', 'code']);

function validateRecord(r, i) {
  const err = m => { throw new Error(`record ${i + 1} (${r.id || r.patient}): ${m}`); };
  if (!r.model) err('missing model');
  if (!r.patient) err('missing patient');
  for (const f of TIME_FIELDS) if (r[f] !== undefined && !ISO.test(r[f])) err(`${f} is not in the format YYYY-MM-DDTHH:MM:SS.sssZ`);
  if (r.model !== 'Model Patient') {
    if (!r.id) err('missing id');
    if (!r.availableAt) err('missing availableAt');
  } else if (!r.admittedAt) err('patient has no admittedAt');
}

// The time when a record becomes available to the replayer.
function availability(r, oracle) {
  if (r.model === 'Model Patient') return ms(r.admittedAt);
  if (oracle) return ms(r.observedAt || r.startedAt || r.endedAt || r.availableAt);
  return ms(r.arriveAt || r.availableAt);
}

// The model concept is taken from the application file: "Observation: Model: Model Creatinine".
function conceptsOf(bsl) {
  const m = {};
  for (const line of bsl.split('\n')) {
    const x = /^(\w+): Model: (Model .+?)\s*$/.exec(line);
    if (x) m[x[2]] = x[1];
  }
  return m;
}

function packet(r, concept, seen, oracle) {
  const label = r.model === 'Model Patient' ? r.patient : r.id;
  const lines = [`${concept}: Individual: ${label}`, `: Model: ${r.model}`];
  const isUpdate = seen.has(label);
  const rec = { ...r };
  if (oracle && rec.availableAt) rec.availableAt = rec.observedAt || rec.startedAt || rec.availableAt;
  for (const f of FIELD_ORDER) {
    if (rec[f] === undefined || rec[f] === null) continue;
    if (r.model === 'Model Patient' && f === 'patient') continue;
    if (isUpdate && IMMUTABLE_ON_UPDATE.has(f)) continue;
    const v = String(rec[f]);
    if (v.includes('\n') || v.includes('#')) throw new Error(`${label}.${f}: invalid characters`);
    lines.push(`: ${f}: ${v}`);
  }
  seen.add(label);
  return { label, text: lines.join('\n') };
}

function applySettings(initText, set) {
  let t = initText;
  for (const [k, v] of Object.entries(set)) {
    const re = new RegExp(`^: ${k}: .*$`, 'm');
    if (!re.test(t)) throw new Error(`--set: parameter ${k} is not in init`);
    t = t.replace(re, `: ${k}: ${v}`);
  }
  return t;
}

// ---------- engine build (document 22, T6) ----------
const ENGINE_PACKAGES = [
  { name: 'eventflow-core', src: ['src', 'genesis', 'package.json', 'tsconfig.json'], dist: 'dist/engine/storage.js' },
  { name: 'eventflow-bsl', src: ['src', 'package.json', 'tsconfig.json'], dist: 'dist/index.js' },
];
function engineBuild() {
  const git = args => { try { return require('child_process').execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\s+$/, ''); } catch (_) { return null; } };
  const head = git(['rev-parse', '--short', 'HEAD']);
  const problems = [], packages = [];
  for (const p of ENGINE_PACKAGES) {
    const paths = p.src.map(x => `packages/${p.name}/${x}`);
    const last = git(['log', '-1', '--format=%h %cI', '--', ...paths]);
    const [commit, committedAt] = last ? last.split(' ') : [null, null];
    const dirty = (git(['status', '--porcelain', '--', ...paths]) || '').split('\n').filter(Boolean).map(l => l.slice(3));
    let builtAt = null;
    try { builtAt = fs.statSync(path.join(ROOT, 'packages', p.name, p.dist)).mtime.toISOString(); } catch (_) {}
    if (!builtAt) problems.push(`${p.name}: нет сборки ${p.dist}`);
    else if (committedAt && Date.parse(committedAt) > Date.parse(builtAt)) problems.push(`${p.name}: исходники изменены коммитом ${commit} (${committedAt}) после сборки dist (${builtAt})`);
    if (dirty.length) problems.push(`${p.name}: незакоммиченные правки исходников — ${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? ' …' : ''}`);
    packages.push({ name: p.name, commit, committedAt, builtAt });
  }
  // the build commit is the later of the source commits of the two packages
  const newest = packages.filter(x => x.committedAt).sort((x, y) => Date.parse(y.committedAt) - Date.parse(x.committedAt))[0];
  return { head, commit: newest ? newest.commit : head, builtAt: packages[0].builtAt, packages, problems };
}

// ---------- run of one patient ----------
function loadEngine() {
  const { EventFlowStorage } = require(ROOT + '/packages/eventflow-core/dist/engine/storage');
  const { loadGenesisMetaFromText } = require(ROOT + '/packages/eventflow-bsl/dist');
  const meta = loadGenesisMetaFromText(fs.readFileSync(ROOT + '/packages/eventflow-core/genesis/genesis-kernel.md', 'utf8'));
  return { EventFlowStorage, meta };
}

function runPatient(engine, ctx, pid, recs, until) {
  const t0 = Date.now();
  const s = new engine.EventFlowStorage('aki-' + pid);
  const commits = [], rejections = [], futureViolations = [];
  const evOwner = new Map(); // event id → commit number
  // revocation moment: the commit number in which the event became deleted (value replacement, inference revocation) — for the slice at t
  const delAt = new Map();
  let curCommit = null;
  const log = s._log, markDeleted = log.markDeleted.bind(log);
  log.markDeleted = id => { if (!delAt.has(id)) delAt.set(id, curCommit); markDeleted(id); };
  let clockT = null;

  const apply = (text, mode, label, actor) => {
    if (actor) s.actor = s.maybeByLabel(actor).id;
    const before = s.listEvents().length;
    curCommit = commits.length;
    const quiet = console.log; console.log = () => {};
    let r; try { r = s.commitSemanticBslFlowV1Packet(text, { genesisMeta: engine.meta, mode }); } finally { console.log = quiet; }
    const idx = commits.length;
    commits.push({ index: idx, label, actor: actor || null, mode, clock: clockT === null ? null : iso(clockT), ok: !!r.ok });
    const evs = s.listEvents();
    for (let i = before; i < evs.length; i++) evOwner.set(evs[i].id, idx);   // the log is append-only
    if (!r.ok) rejections.push({ commit: idx, label, errors: r.errors || r });
    return r;
  };
  const tick = t => {
    if (clockT !== null && t <= clockT) return;
    clockT = t;
    apply(`Clock: Individual: Sim Clock\n: Model: Model Clock\n: now: ${iso(t)}`, 'authoring', 'tick', 'clock');
  };

  const app = apply(ctx.modelText, 'replay', 'app');
  const extra = ctx.withModels.map(m => apply(m.text, 'replay', 'app'));   // label app: not part of the state comparison
  const ini = apply(ctx.initText, 'replay', 'init');
  if (!app.ok || !ini.ok || extra.some(r => !r.ok)) throw new Error('application failed to load: ' + JSON.stringify(rejections).slice(0, 2000));

  // groups by availability time; the patient comes first in its group
  let items = recs.map((r, i) => ({ r, i, t: availability(r, ctx.oracle) }));
  // The patient is created with the earliest record: outpatient history is available before admission (document 02, Sec. 6).
  const first = Math.min(...items.map(x => x.t));
  for (const x of items) if (x.r.model === 'Model Patient') x.t = Math.min(x.t, first);
  if (until !== undefined) items = items.filter(x => x.t <= until);   // cut after the patient has got its time
  if (!items.length) throw new Error(`cut ${iso(until)}: patient ${pid} has no records by this moment`);
  items
    .sort((a, b) => a.t - b.t || (a.r.model === 'Model Patient' ? -1 : 0) - (b.r.model === 'Model Patient' ? -1 : 0) || a.i - b.i);
  const seen = new Set();
  const patientRec = recs.find(r => r.model === 'Model Patient');
  let lastT = items[0].t;
  // regular ticks from admission (default) or from the first record; the tick grid is the same as before
  const tickFrom = ctx.ticksFrom === 'first' || !patientRec || !patientRec.admittedAt ? -Infinity : ms(patientRec.admittedAt);
  for (const it of items) {
    if (clockT !== null) {
      let h = clockT + ctx.tick;
      if (h < tickFrom) h += Math.ceil((tickFrom - h) / ctx.tick) * ctx.tick;   // skip the grid before admission
      for (; h < it.t; h += ctx.tick) tick(h);
    }
    tick(it.t);
    const concept = ctx.concepts[it.r.model];
    if (!concept) { rejections.push({ label: it.r.id, errors: 'модель не найдена в приложении: ' + it.r.model }); continue; }
    const p = packet(it.r, concept, seen, ctx.oracle);
    if (it.t > clockT) futureViolations.push({ label: p.label, availableAt: iso(it.t), clock: iso(clockT) });
    apply(p.text, 'authoring', p.label, 'feed');
    lastT = it.t;
  }
  const endT = until !== undefined ? until
    : (patientRec && patientRec.dischargedAt ? Math.max(ms(patientRec.dischargedAt), lastT) : lastT) + ctx.tail;
  {
    let h = clockT + ctx.tick;
    // cut before admission: skip the grid before admission the same way as between records (in a full run we get here after discharge)
    if (until !== undefined && h < tickFrom) h += Math.ceil((tickFrom - h) / ctx.tick) * ctx.tick;
    for (; h <= endT; h += ctx.tick) tick(h);
    if (ctx.exactEnd) tick(endT);
  }

  // export
  const lbl = x => { const e = s.maybeById(x); return e ? (e.value ?? x) : x; };
  const events = s.listEvents().map(e => ({
    id: e.id, base: e.base, type: e.type, value: e.value, actor: lbl(e.actor), model: lbl(e.model),
    cause: e.cause || [], deleted: s.isDeleted(e.id), commit: evOwner.has(e.id) ? evOwner.get(e.id) : null,
    deletedAt: delAt.has(e.id) ? delAt.get(e.id) : null,
  }));
  const ms_ = Date.now() - t0;
  // short summary: cases and final stage
  const caseConcept = s.maybeByLabel('AKICase');
  const cases = caseConcept ? s.listConceptIndividuals(caseConcept.id).map(c => {
    const live = events.filter(e => e.base === c.id && !e.deleted);
    const get = k => (live.find(e => lbl(e.type) === k) || {}).value;
    return { case: c.value, onsetAt: get('onsetAt'), stage: get('stage'), resolvedAt: get('resolvedAt') };
  }) : [];
  return {
    meta: { ...ctx.meta, patient: pid, ...(until !== undefined ? { until: iso(until) } : {}), wallMs: ms_, events: events.length, commits: commits.length },
    summary: { cases, rejections: rejections.length, futureViolations: futureViolations.length },
    commits, rejections, futureViolations, events,
  };
}

// ---------- orchestration ----------
function sha(text) { return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16); }

function buildContext(a) {
  const modelText = fs.readFileSync(a.model, 'utf8');
  const withModels = a.with.map(f => ({ file: path.relative(PROJECT, path.resolve(f)), text: fs.readFileSync(f, 'utf8') }));
  const initText = applySettings(fs.readFileSync(a.init, 'utf8'), a.set);
  const hold = /^: resolutionHold: (\d+)/m.exec(initText);
  const tail = a.tail !== undefined ? a.tail : hold ? +hold[1] : 172800;
  let engineVersion = null;
  try { engineVersion = require(ROOT + '/packages/eventflow-core/package.json').version; } catch (_) {}
  // engine build (T6): commit of the sources dist was built from, and the build time — the package version does not change between edits
  const eb = engineBuild();
  const engineCommit = eb.commit, engineBuiltAt = eb.builtAt;
  return {
    modelText, initText, withModels, concepts: Object.assign(conceptsOf(modelText), ...withModels.map(m => conceptsOf(m.text))), oracle: a.oracle, tick: a.tick * 1000, tail: tail * 1000, // ms
    ticksFrom: a.ticksFrom, exactEnd: a.exactEnd,
    meta: { label: a.label, model: path.relative(PROJECT, path.resolve(a.model)), modelSha: sha(modelText),
      init: path.relative(PROJECT, path.resolve(a.init)), initSha: sha(initText),
      ...(withModels.length ? { with: withModels.map(m => ({ file: m.file, sha: sha(m.text) })) } : {}), settingsOverride: a.set,
      oracle: a.oracle, tickSeconds: a.tick, tailSeconds: tail, ticksFrom: a.ticksFrom, ...(a.exactEnd ? { exactEnd: true } : {}), engine: 'eventflow-core ' + engineVersion, engineCommit, engineBuiltAt,
      engineHead: eb.head, ...(eb.problems.length ? { engineStale: eb.problems } : {}),
      stream: path.relative(PROJECT, path.resolve(a.stream)), runAt: new Date().toISOString() },
  };
}

function groupByPatient(recs, only) {
  const by = new Map();
  recs.forEach((r, i) => { validateRecord(r, i); if (only && !only.includes(r.patient)) return;
    if (!by.has(r.patient)) by.set(r.patient, []); by.get(r.patient).push(r); });
  for (const [pid, rs] of by) if (!rs.some(r => r.model === 'Model Patient')) throw new Error(`patient ${pid} has no Model Patient record`);
  return by;
}

// run tasks: per patient, or per stream cut (--cuts)
function tasksOf(a, pids) {
  if (!a.cuts) return pids.map(p => ({ name: p, patient: p }));
  return a.cuts.filter(c => !a.taskNames || a.taskNames.includes(c.name));
}

// one task: run, export, summary line
function runTask(a, ctx, engine, by, t) {
  const recs = by.get(t.patient);
  if (!recs) throw new Error('no patient ' + t.patient);
  const res = runPatient(engine, ctx, t.patient, recs, t.until === undefined ? undefined : ms(t.until));
  fs.writeFileSync(path.join(a.out, `${t.name}.json`), JSON.stringify(res));
  return { patient: t.name, ms: res.meta.wallMs, events: res.meta.events, ...res.summary };
}

function runList(a, pids) {
  const ctx = buildContext(a);
  const engine = loadEngine();
  const tasks = tasksOf(a, pids);
  const by = groupByPatient(readStream(a.stream), [...new Set(tasks.map(t => t.patient))]);
  const out = [];
  for (const t of tasks) { const line = runTask(a, ctx, engine, by, t); out.push(line); report(line); }
  return out;
}

// queue worker: takes tasks one by one from the parent until it sends stop
function runQueueWorker(a, pids) {
  const ctx = buildContext(a);
  const engine = loadEngine();
  const tasks = new Map(tasksOf(a, pids).map(t => [t.name, t]));
  const by = groupByPatient(readStream(a.stream), [...new Set([...tasks.values()].map(t => t.patient))]);
  process.on('message', m => {
    if (m.type === 'stop') { process.disconnect(); return; }
    process.send({ type: 'done', line: runTask(a, ctx, engine, by, tasks.get(m.name)) });
  });
  process.send({ type: 'ready' });
}

function report(l) {
  const cs = l.cases.map(c => `${c.case}: стадия ${c.stage ?? '—'}, начало ${c.onsetAt ?? '—'}${c.resolvedAt ? ', конец ' + c.resolvedAt : ''}`).join('; ') || 'случаев нет';
  const warn = (l.rejections ? ` ⚠ отклонено записей: ${l.rejections}` : '') + (l.futureViolations ? ` ⚠ будущее: ${l.futureViolations}` : '');
  console.log(`${l.patient}\t${(l.ms / 1000).toFixed(1)} с\t${l.events} событий\t${cs}${warn}`);
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  fs.mkdirSync(a.out, { recursive: true });
  if (a.worker) { runQueueWorker(a, a.patients); return; }
  const eb = engineBuild();
  if (eb.problems.length) {
    const msg = `сборка движка устарела (${ROOT}):\n  ${eb.problems.join('\n  ')}`;
    if (!a.allowStaleDist) throw new Error(`${msg}\nRebuild dist (npm run build in the package) or run with --allow-stale-dist`);
    console.error(`⚠ ${msg}\n  --allow-stale-dist: прогон продолжается, причина записана в метаданные (engineStale)`);
  }
  const recs = readStream(a.stream);
  const byPid = groupByPatient(recs, a.patients);
  const pids = [...byPid.keys()];
  // time grows faster than linearly with the number of records, so long tasks go first: otherwise the last long
  // task, started late, holds up the whole run
  const size = t => byPid.get(t.patient).filter(r => t.until === undefined || ms(r.availableAt ?? r.observedAt) <= ms(t.until)).length;
  const names = tasksOf(a, pids).map(t => ({ name: t.name, n: size(t) })).sort((x, y) => y.n - x.n || (x.name < y.name ? -1 : 1)).map(t => t.name);
  const t0 = Date.now();
  let lines = [];
  if (a.jobs <= 1 || names.length <= 1) lines = runList(a, pids);
  else {
    const n = Math.min(a.jobs, names.length);
    const base = process.argv.slice(2).filter((x, i, arr) => x !== '--jobs' && arr[i - 1] !== '--jobs' && x !== '--patients' && arr[i - 1] !== '--patients');
    const sel = a.cuts ? '--task-names' : '--patients';
    const queue = [...names];
    const next = w => (queue.length ? w.send({ type: 'task', name: queue.shift() }) : w.send({ type: 'stop' }));
    await Promise.all(Array.from({ length: n }, () => new Promise((res, rej) => {
      const w = fork(__filename, [...base, '--worker', sel, names.join(',')]);
      w.on('message', m => {
        if (m.type === 'done') { lines.push(m.line); report(m.line); }
        if (m.type === 'ready' || m.type === 'done') next(w);
      });
      w.on('exit', c => c === 0 ? res() : rej(new Error('process exited with code ' + c)));
    })));
  }
  const ctx = buildContext(a);
  const manifest = { ...ctx.meta, patients: lines.sort((x, y) => x.patient < y.patient ? -1 : 1), totalMs: Date.now() - t0 };
  fs.writeFileSync(path.join(a.out, 'manifest.json'), JSON.stringify(manifest, null, 1));
  const bad = lines.filter(l => l.rejections || l.futureViolations).length;
  console.log(`итого: ${lines.length} пациентов, ${((Date.now() - t0) / 1000).toFixed(1)} с; с замечаниями: ${bad}; → ${a.out}`);
  if (bad) process.exitCode = 2;
}

if (require.main === module) main().catch(e => { console.error('error:', e.message); process.exit(1); });
module.exports = { readStream, packet, conceptsOf, availability, runPatient, buildContext, loadEngine, engineBuild };
