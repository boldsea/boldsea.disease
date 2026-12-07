#!/usr/bin/env node
// Domain validator of a model (T4): rules 1–10 of document 02, Sec. 8, plus loading into the engine.
// Runs on the model file before every run; these are the model-building rules for the LLM.
//
//   node model/validate.cjs [--model model/aki-course.bsl] [--init model/aki-init.bsl] [--strict]
//   node model/validate.cjs --model model/sepsis.bsl --init model/sepsis-init.bsl --with model/aki-course.bsl --with model/aki-init.bsl --with model/sepsis-records.bsl
//
// --with — files the model builds on (document 14, R3): loaded into the engine before it, their models merge with the models
// of the file by name (a model may add properties to another file's models). Rules check the merged models,
// findings are shown for all files. A line marked `# [SOFA]` (or `# [table]`) is a published threshold
// table: rule 5 does not count its literals as parameters.
// The mark `# [ready]` on a Condition is a checked readiness guard (window empty or inference computed): rule 11 skips it.
//
// Levels: ERROR — rule violation; WARN — incompleteness allowed before step 2 (rule sources);
// --strict turns WARN into ERROR (this is how the validator runs from step 2 and when a model is frozen).
// Exit code: 0 — no errors, 1 — there are errors.
'use strict';
const fs = require('fs');
const path = require('path');
const PROJECT = path.resolve(__dirname, '..');
const ROOT = require('../replayer/boldsea-root.cjs').boldseaRoot(PROJECT);

const args = { model: path.join(PROJECT, 'model/aki-course.bsl'), init: path.join(PROJECT, 'model/aki-init.bsl'), strict: false,
  clinical: ['Observation', 'Intervention', 'AKICase', 'Patient', 'SepsisCase'], noEngine: false, with: [] };
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i], v = () => process.argv[++i];
  if (k === '--model') args.model = v();
  else if (k === '--init') args.init = v();
  else if (k === '--strict') args.strict = true;
  else if (k === '--no-engine') args.noEngine = true;
  else if (k === '--with') args.with.push(v());
  else { console.error('unknown argument ' + k); process.exit(2); }
}

// ---------- parsing ----------
// Model → properties → constraints (Condition, SetValue, …), nested properties, line numbers.
function parse(text, file = '', into = null) {
  const lines = text.split('\n');
  const types = into ? into.types : {};   // property name → DataType / Relation / Act
  const models = into ? into.models : []; // { concept, name, line, props: [] }; models with the same name merge
  const L = n => file ? `${file}:${n}` : n;
  let decl = null, model = null, prop = null, nested = null, lastR = null;
  lines.forEach((raw, i) => {
    const n = i + 1;
    if (/^\s*#/.test(raw) || !raw.trim()) return;
    let m;
    if (/^ {4}/.test(raw) && lastR) { lastR.expr += '\n' + raw; return; }        // continuation of a block SetValue
    if ((m = /^(Attribute|Relation|Act): Individual: (\S+)\s*$/.exec(raw))) { decl = m[2]; types[decl] = { kind: m[1] }; model = null; return; }
    if (decl && (m = /^: DataType: (\S+)/.exec(raw))) { types[decl].dataType = m[1]; return; }
    if ((m = /^(\w+): Model: (Model .+?)\s*$/.exec(raw))) { decl = null; model = models.find(x => x.name === m[2]); if (!model) { model = { concept: m[1], name: m[2], line: L(n), props: [], restr: [] }; models.push(model); } prop = nested = lastR = null; return; }
    if ((m = /^\w+: Individual: /.exec(raw))) { decl = null; model = null; return; }
    if (!model) return;
    if ((m = /^: (Attribute|Relation|Act): (\S+)\s*$/.exec(raw))) { prop = { kind: m[1], name: m[2], line: L(n), restr: [], nested: [] }; model.props.push(prop); nested = null; lastR = null; return; }
    if ((m = /^:: (Attribute|Relation): (\S+)\s*$/.exec(raw)) && prop) { nested = { kind: m[1], name: m[2], line: L(n), restr: [], parent: prop }; prop.nested.push(nested); lastR = null; return; }
    if ((m = /^::: (\w+):\s?(.*)$/.exec(raw)) && nested) { lastR = { key: m[1], expr: m[2], line: L(n) }; nested.restr.push(lastR); return; }
    if ((m = /^:: (\w+):\s?(.*)$/.exec(raw)) && prop) { lastR = { key: m[1], expr: m[2], line: L(n) }; prop.restr.push(lastR); nested = null; return; }
    if ((m = /^: (\w+):\s?(.*)$/.exec(raw))) { lastR = { key: m[1], expr: m[2], line: L(n) }; model.restr.push(lastR); prop = null; return; }
  });
  return { lines, types, models };
}

// Initial values: rule sources (ruleRef, acceptedBy).
function parseRuleSources(text) {
  const out = [];
  let cur = null;
  for (const raw of text.split('\n')) {
    let m;
    if ((m = /^RuleSource: Individual: (\S+)/.exec(raw))) { cur = { id: m[1] }; out.push(cur); continue; }
    if (/^\w+: Individual: /.test(raw)) { cur = null; continue; }
    if (cur && (m = /^: (\w+): (.*)$/.exec(raw))) cur[m[1]] = m[2].trim();
  }
  return out;
}

const stripStrings = e => e.replace(/"(?:[^"\\]|\\.)*"/g, '""');
const all = p => [...p.restr, ...p.nested.flatMap(x => x.restr)];
const get = (p, key) => p.restr.filter(r => r.key === key);

// ---------- rules ----------
function validate(text, initText, withFiles = []) {
  const ctx = { types: {}, models: [] };
  for (const f of withFiles) parse(f.text, f.name, ctx);
  const { types, models } = parse(text, withFiles.length ? shownName : '', ctx);
  const findings = [];
  const seen = new Set();
  const add = (level, rule, line, msg) => { const k = `${rule}|${line}|${msg}`; if (!seen.has(k)) { seen.add(k); findings.push({ level, rule, line, msg }); } };
  const clinical = models.filter(m => args.clinical.includes(m.concept));
  const exprs = [];   // { model, prop, r }
  let tableLiterals = 0;
  for (const m of models) {
    for (const r of m.restr) exprs.push({ model: m, prop: null, r });
    for (const p of m.props) for (const r of all(p)) exprs.push({ model: m, prop: p, r });
  }
  const isExpr = k => ['SetValue', 'Condition', 'ValueCondition', 'Permission', 'SetRange', 'Default'].includes(k);

  // 1. No $.now and .$Date in clinical models
  for (const x of exprs) if (args.clinical.includes(x.model.concept) && isExpr(x.r.key) && /\$\.now\b|\.\$Date\b|\$Now\b/.test(stripStrings(x.r.expr)))
    add('ERROR', 1, x.r.line, `${x.model.name}: «сейчас» только через @("Sim Clock").now`);

  // 2. Time gates on observations and interventions
  for (const m of clinical) {
    const prop = n => m.props.find(p => p.name === n);
    const imm = p => p && get(p, 'Immutable').some(r => r.expr.trim() === '1');
    if (m.concept === 'Observation') {
      for (const n of ['observedAt', 'availableAt']) if (!prop(n)) add('ERROR', 2, m.line, `${m.name}: нет ${n}`); else if (!imm(prop(n))) add('ERROR', 2, prop(n).line, `${m.name}.${n}: нужен Immutable`);
      const v = prop('value') || prop('code');   // for a diagnosis the ICD code plays the role of value (AKI v2.15)
      const res = prop('result');   // culture: the result plays the role of value and arrives as an update (not Immutable)
      if (!v && res) {
        const c = get(res, 'Condition').map(r => r.expr).join(' ');
        if (!/IsDefined\(\$\$\.observedAt\)/.test(c) || !/IsDefined\(\$\$\.availableAt\)/.test(c)) add('ERROR', 2, res.line, `${m.name}.result: Condition на observedAt и availableAt`);
      } else if (!v) add('ERROR', 2, m.line, `${m.name}: нет value`);
      else {
        const c = get(v, 'Condition').map(r => r.expr).join(' ');
        if (!/IsDefined\(\$\$\.observedAt\)/.test(c) || !/IsDefined\(\$\$\.availableAt\)/.test(c)) add('ERROR', 2, v.line, `${m.name}.${v.name}: Condition на observedAt и availableAt`);
        if (!imm(v)) add('ERROR', 2, v.line, `${m.name}.${v.name}: нужен Immutable`);
      }
    }
    if (m.concept === 'Intervention') {
      const a = prop('availableAt'), s = prop('startedAt');
      if (!a) add('ERROR', 2, m.line, `${m.name}: нет availableAt`); else if (!imm(a)) add('ERROR', 2, a.line, `${m.name}.availableAt: нужен Immutable`);
      if (!s) add('ERROR', 2, m.line, `${m.name}: нет startedAt`);
      else {
        if (!get(s, 'Condition').some(r => /IsDefined\(\$\$\.availableAt\)/.test(r.expr))) add('ERROR', 2, s.line, `${m.name}.startedAt: Condition на availableAt`);
        if (!imm(s)) add('ERROR', 2, s.line, `${m.name}.startedAt: нужен Immutable`);
      }
    }
  }

  // 3. A rule source for every inference of clinical models
  const sources = parseRuleSources(initText);
  const byRef = new Map(sources.filter(s => s.ruleRef).map(s => [s.ruleRef, s]));
  let derived = 0, covered = 0, accepted = 0;
  const missing = [];
  for (const m of clinical) for (const p of m.props) {
    const rules = [p, ...p.nested].filter(q => q.restr.some(r => r.key === 'SetValue' || (r.key === 'Condition' && q.kind !== 'Act')));
    for (const q of rules) {
      // data record gates (Condition on fields written by feed) are not clinical rules
      if (!q.restr.some(r => r.key === 'SetValue') && q.restr.some(r => r.key === 'Permission')) continue;
      derived++;
      const ref = `${m.name} / ${q.parent ? q.parent.name + '.' : ''}${q.name}`;
      const s = byRef.get(ref);
      if (s) { covered++; if (s.acceptedBy) accepted++; else add('WARN', 3, q.line, `${ref}: источник ${s.id} не принят экспертом (acceptedBy)`); }
      else missing.push({ ref, line: q.line });
    }
  }
  for (const x of missing) add('WARN', 3, x.line, `${x.ref}: нет RuleSource`);

  // 4. $$$ only for Boolean facts
  for (const x of exprs) for (const mm of stripStrings(x.r.expr).matchAll(/\$\$\$\.(\w+)/g)) {
    const t = types[mm[1]];
    if (!t || t.dataType !== 'Boolean') add('ERROR', 4, x.r.line, `$$$.${mm[1]}: закрытый мир только для булевых фактов модели (тип ${t ? t.dataType || t.kind : 'не объявлен'})`);
  }

  // 5. Numeric literals — only 0, 1, 3600; stage codes 2/3 — only as a branch result or in a comparison with the stage
  for (const x of exprs) {
    if (!args.clinical.includes(x.model.concept) || !['SetValue', 'Condition', 'ValueCondition'].includes(x.r.key)) continue;
    if (x.r.expr.includes('\n')) continue;    // block BSL packet
    const e = stripStrings(x.r.expr);
    for (const mm of e.matchAll(/(?<![\w.$])(\d+(?:\.\d+)?)(?![\w.])/g)) {
      const v = mm[1], before = e.slice(0, mm.index);
      if (['0', '1', '3600'].includes(v)) continue;
      if (/#\s*\[(SOFA|table)\]/.test(x.r.expr)) { tableLiterals++; continue; }
      const stageCode = ['2', '3'].includes(v) && (/[?:]\s*$/.test(before) || /stage\w*\s*(==|>=|<=|>|<|!=)\s*$/.test(before));
      if (!stageCode) add('ERROR', 5, x.r.line, `литерал ${v}: вынести в параметр модели (Settings, R8)`);
    }
  }

  // 6. No condition reads episodeStatus
  for (const x of exprs) if (['Condition', 'Permission', 'SetRange', 'ValueCondition'].includes(x.r.key) && /\bepisodeStatus\b/.test(x.r.expr))
    add('ERROR', 6, x.r.line, 'условие читает episodeStatus (R1)');

  // 7. A number picked from a series — via a relation to the picked observation
  for (const m of clinical) for (const p of m.props) for (const r of get(p, 'SetValue')) {
    const e = stripStrings(r.expr);
    if (p.kind === 'Attribute' && /\b(MinOf|MaxOf)\(\$\(/.test(e)) add('ERROR', 7, r.line, `${m.name}.${p.name}: минимум/максимум ряда — через отношение-основание (First(OrderBy(…)) на Relation)`);
    if (p.kind === 'Attribute' && /\$\((First|Last)\(OrderBy\(\$\(/.test(e)) add('WARN', 7, r.line, `${m.name}.${p.name}: значение берётся у выбранного наблюдения без отношения-основания`);
  }

  // 8. Derived observations — after value; window candidates — only with value
  const obsModels = new Set(models.filter(m => m.concept === 'Observation').map(m => m.name));
  for (const m of clinical.filter(m => m.concept === 'Observation')) for (const p of m.props) for (const r of get(p, 'SetValue')) {
    const e = r.expr;
    const qs = [...e.matchAll(/\$\(\$Model == "([^"]+)"([^)]*(?:\([^)]*\)[^)]*)*)\)/g)];
    if (!qs.length) continue;
    if (!get(p, 'Condition').some(c => /IsDefined\(\$\$\.value\)/.test(c.expr))) add('ERROR', 8, p.line, `${m.name}.${p.name}: запрос по ряду без Condition IsDefined($$.value)`);
    for (const q of qs) if (obsModels.has(q[1]) && /\$\.observedAt/.test(q[2]) && !/IsDefined\(\$\$It\.value\)\s*==\s*true/.test(q[2]))
      add('ERROR', 8, r.line, `${m.name}.${p.name}: окно по ${q[1]} без фильтра IsDefined($$It.value) == true`);
  }

  // 9. Removed on 22 November (AKI v2.10, document 16, M2): freezing windows over frequent series (⚠7) was needed for speed;
  // after T-435 urine output windows are not slower without it, and freezing prevented revision by a late record (M7).

  // 11. Grounds are not in Condition (document 16, M6; log class 1 of Z4). Condition reads do not get into Cause:
  // an engine inference that is read only in Condition, and not in SetValue of the same property, will not be grounds.
  // Put a check on another rule's inference in SetValue (… ? value : undefined); in Condition — a once-only guard
  // (Count(...) == 0) and presence of record data (feed fields, parameters).
  // The warning is only about comparing an inference value ($$.x == …, $$.x >= …): a readiness guard IsDefined($$.x) /
  // IsUndefined($$.x) is allowed — the grounds reach Cause through what SetValue reads.
  const derivedNames = new Set();
  let readyGuards = 0;
  for (const m of models) for (const p of m.props) for (const q of [p, ...p.nested]) if (q.restr.some(r => r.key === 'SetValue')) derivedNames.add(q.name);
  for (const m of clinical) for (const p of m.props) for (const q of [p, ...p.nested]) {
    const setv = q.restr.filter(r => r.key === 'SetValue').map(r => stripStrings(r.expr)).join(' ');
    if (!setv) continue;
    for (const c of q.restr.filter(r => r.key === 'Condition')) {
      if (/#\s*\[ready\]/.test(c.expr)) { readyGuards++; continue; }   // checked readiness guard
      const e = stripStrings(c.expr).replace(/Is(Un)?[Dd]efined\(\$\$\.\w+\)/g, ' ');
      const reads = new Set([...e.matchAll(/\$\$\.(\w+)/g)].map(x => x[1]));
      for (const x of reads) if (derivedNames.has(x) && !new RegExp(`\\$\\$?\\.${x}\\b`).test(setv))
        add('WARN', 11, c.line, `${m.name}.${q.name}: значение вывода $$.${x} проверяется только в Condition — основания в Cause не будет; проверку — в SetValue (… ? значение : undefined)`);
    }
  }

  // 10. # inside a string literal
  for (const x of exprs) for (const s of x.r.expr.matchAll(/"(?:[^"\\]|\\.)*"/g)) if (s[0].includes('#')) add('ERROR', 10, x.r.line, `# внутри строки ${s[0]}: читается как комментарий`);

  return { findings, stats: { models: models.length, clinical: clinical.length, derived, covered, accepted, tableLiterals, readyGuards } };
}

// ---------- loading into the engine ----------
function engineLoad(text, initText, withFiles = []) {
  const { EventFlowStorage } = require(ROOT + '/packages/eventflow-core/dist/engine/storage');
  const { loadGenesisMetaFromText } = require(ROOT + '/packages/eventflow-bsl/dist');
  const meta = loadGenesisMetaFromText(fs.readFileSync(ROOT + '/packages/eventflow-core/genesis/genesis-kernel.md', 'utf8'));
  const s = new EventFlowStorage('validate');
  const L = console.log; const res = [];
  for (const [name, t] of [...withFiles.map(f => [f.name, f.text]), ['модель', text], ['начальные значения', initText]]) {
    console.log = () => {};
    let r; try { r = s.commitSemanticBslFlowV1Packet(t, { genesisMeta: meta, mode: 'replay' }); } finally { console.log = L; }
    res.push({ name, ok: !!r.ok, diag: r.ok ? [] : (r.diagnostics || [{ message: r.message || JSON.stringify(r).slice(0, 300) }]) });
    if (!r.ok) break;
  }
  return res;
}

const text = fs.readFileSync(args.model, 'utf8');
const initText = fs.readFileSync(args.init, 'utf8');
const relName = f => { const r = path.relative(PROJECT, path.resolve(f)); return r.startsWith('..') ? path.basename(f) : r; };
const shownName = relName(args.model);
const withFiles = args.with.map(f => ({ name: relName(f), text: fs.readFileSync(f, 'utf8') }));
// rule sources are looked up in all init files
const { findings, stats } = validate(text, [initText, ...withFiles.map(f => f.text)].join('\n'), withFiles);
let errors = 0, warns = 0;
if (!args.noEngine) for (const r of engineLoad(text, initText, withFiles)) {
  if (r.ok) continue;
  errors++;
  for (const d of r.diag) console.log(`ERROR  загрузка  ${r.name}${d.position ? ':' + d.position.start.line : ''}  ${d.code || ''} ${d.message}`);
}
findings.sort((a, b) => a.rule - b.rule || a.line - b.line);
const rel = path.relative(PROJECT, path.resolve(args.model));
const shown = rel.startsWith('..') ? path.basename(args.model) : rel;
for (const f of findings) {
  const level = f.level === 'WARN' && args.strict ? 'ERROR' : f.level;
  if (level === 'ERROR') errors++; else warns++;
  console.log(`${level.padEnd(5)}  правило ${String(f.rule).padEnd(2)} ${typeof f.line === 'string' ? f.line : shown + ':' + f.line}  ${f.msg}`);
}
console.log(`\nмоделей ${stats.models} (клинических ${stats.clinical}); выводов ${stats.derived}, с источником ${stats.covered}, принято экспертом ${stats.accepted}${stats.tableLiterals ? `; литералов опубликованной таблицы ${stats.tableLiterals}` : ''}${stats.readyGuards ? `; охран готовности [ready] ${stats.readyGuards}` : ''}`);
console.log(`ошибок ${errors}, предупреждений ${warns}${args.strict ? ' (строгий режим)' : ''}`);
process.exit(errors ? 1 : 0);
