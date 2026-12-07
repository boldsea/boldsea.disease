#!/usr/bin/env node
// Probes for document 05 "Engine proposals". Each probe is a minimal model independent of the AKI model.
// PASS — the engine already behaves as proposed; FAIL — the proposal is not implemented (current behaviour in the output).
//   node probe/engine-checks.cjs            all probes
//   node probe/engine-checks.cjs E1 E3      selected ones
'use strict';
const root = require('../replayer/boldsea-root.cjs').boldseaRoot();
const fs = require('fs');
const { EventFlowStorage } = require(root + '/packages/eventflow-core/dist/engine/storage');
const { loadGenesisMetaFromText } = require(root + '/packages/eventflow-bsl/dist');
const meta = loadGenesisMetaFromText(fs.readFileSync(root + '/packages/eventflow-core/genesis/genesis-kernel.md', 'utf8'));
const LOG = console.log;
const H = 3600e3, T0 = Date.parse('2150-03-01T00:00:00.000Z'), iso = t => new Date(t).toISOString();

function graph(app) {
  const s = new EventFlowStorage('chk');
  const apply = (text, mode = 'authoring', actor) => {
    if (actor) s.actor = s.maybeByLabel(actor).id;
    console.log = () => {};
    try { return s.commitSemanticBslFlowV1Packet(text, { genesisMeta: meta, mode }); } finally { console.log = LOG; }
  };
  const r = app ? apply(app, 'replay') : { ok: true };
  const lbl = x => { const e = s.maybeById(x); return e ? (e.value ?? x) : x; };
  const ev = (base, type) => s.listEvents().filter(e => e.base === base && lbl(e.type) === type);
  const live = (base, type) => ev(base, type).filter(e => !s.isDeleted(e.id));
  const q = (expr, ctx) => { try { return { v: s.query(expr, ctx) }; } catch (e) { return { err: String(e.message || e).split('\n')[0] }; } };
  const desc = id => { const e = s.maybeById(id); if (!e) return id; const b = s.maybeById(e.base); return `${b ? b.value : e.base}.${lbl(e.type)}`; };
  return { s, apply, loaded: r, lbl, ev, live, q, desc };
}

const OBS_MODEL = (extra) => `Concept: Individual: O
Attribute: Individual: t
: DataType: DateTime
Attribute: Individual: v
: DataType: Numeric
Attribute: Individual: m
: DataType: Numeric
Attribute: Individual: w
: DataType: Integer
O: Model: OM
: Attribute: t
: Attribute: v
:: Condition: IsDefined($$.t)
${extra}`;
const obs = (n, h, v) => `O: Individual: o${n}\n: Model: OM\n: t: ${iso(T0 + h * H)}\n: v: ${v}`;

const checks = {
  E1: {
    title: 'Выводы записи считаются до неподвижной точки, промежуточных значений нет',
    run() {
      const g = graph(`Concept: Individual: T
Attribute: Individual: v
: DataType: Numeric
Attribute: Individual: a
: DataType: Numeric
Attribute: Individual: b
: DataType: String
T: Model: TM
: Attribute: v
: Attribute: a
:: SetValue: $$.v * 2
: Attribute: b
:: SetValue: IsDefined($$.a) ? "full" : "partial"`);
      g.apply('T: Individual: t1\n: Model: TM\n: v: 3');
      const b = g.ev('t1', 'b').map(e => e.value + (g.s.isDeleted(e.id) ? '(заменено)' : ''));
      return { pass: b.length === 1 && b[0] === 'full', got: `b: ${b.join(' → ')}`, want: 'b: full (одно событие на запись)' };
    },
  },
  E2: {
    title: 'Новое наблюдение не пересчитывает окна всех прежних (стоимость записи не растёт с историей)',
    run() {
      const g = graph(OBS_MODEL(`: Attribute: w
:: SetValue: Count($($Model == "OM", IsDefined($$It.v) == true, t <= $.t, DateDiff($.t, $It.t) < 21600))`));
      const N = 160, times = [];
      for (let i = 1; i <= N; i++) { const t = Date.now(); g.apply(obs(i, i, 50)); times.push(Date.now() - t); }
      const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
      const first = avg(times.slice(0, 40)), last = avg(times.slice(-40));
      const ratio = last / Math.max(first, 0.5);
      return { pass: ratio <= 2, got: `запись: первые 40 — ${first.toFixed(1)} мс, последние 40 — ${last.toFixed(1)} мс (×${ratio.toFixed(1)})`, want: 'рост ≤ ×2 при окне 6 ч' };
    },
  },
  E3: {
    title: 'В Cause попадает решающее наблюдение, а не все прочитанные',
    run() {
      const g = graph(OBS_MODEL(`: Attribute: m
:: SetValue: MinOf($($Model == "OM", IsDefined($$It.v) == true, t < $.t, DateDiff($.t, $It.t) <= 172800).v)`));
      g.apply(obs(1, 0, 1.0)); g.apply(obs(2, 24, 1.5)); g.apply(obs(3, 48, 1.1)); g.apply(obs(4, 72, 2.0));
      const m = g.live('o4', 'm')[0];
      const bases = [...new Set((m ? m.cause : []).map(g.desc).map(d => d.split('.')[0]).filter(b => /^o\d$/.test(b) && b !== 'o4'))];
      return { pass: m && bases.length === 1 && bases[0] === 'o3', got: `m = ${m && m.value}; в Cause наблюдения: ${bases.join(', ')} (${m ? m.cause.length : 0} событий)`, want: 'm = 1.1; в Cause только o3' };
    },
  },
  E4: {
    title: 'Есть оператор, возвращающий элемент по минимуму/максимуму ключа (MinBy/MaxBy)',
    run() {
      const g = graph(OBS_MODEL(''));
      g.apply(obs(1, 0, 1.0)); g.apply(obs(2, 1, 0.5));
      const r = g.q('MinBy($($Model == "OM"), $It.v)', 'o1');
      return { pass: !r.err && JSON.stringify(r.v).includes('o2'), got: r.err || JSON.stringify(r.v), want: 'o2' };
    },
  },
  E5: {
    title: 'Чтения из Condition отделены от причин значения',
    run() {
      const g = graph(`Concept: Individual: T
Attribute: Individual: v
: DataType: Numeric
Attribute: Individual: flag
: DataType: Numeric
Attribute: Individual: y
: DataType: Numeric
T: Model: TM
: Attribute: v
: Attribute: flag
: Attribute: y
:: Condition: $$.flag == 1
:: SetValue: $$.v + 1`);
      g.apply('T: Individual: t1\n: Model: TM\n: flag: 1\n: v: 3');
      const y = g.live('t1', 'y')[0];
      const c = y ? y.cause.map(g.desc) : [];
      return { pass: y && !c.includes('t1.flag'), got: `Cause y: ${c.join(', ')}${y && y.guard ? '; Guard: ' + y.guard.map(g.desc).join(', ') : ''}`, want: 'Cause: t1.v; flag — в отдельном поле (Guard)' };
    },
  },
  E6: {
    title: 'Индивид, созданный пакетом DataType: BSL, принадлежит engine, а не сессии-инициатору',
    run() {
      const g = graph(`Concept: Individual: T
Concept: Individual: C
Actor: Individual: feedx
Attribute: Individual: v
: DataType: Numeric
Attribute: Individual: make
: DataType: BSL
Attribute: Individual: note
: DataType: String
C: Model: CM
: Attribute: note
T: Model: TM
: Attribute: v
: Attribute: make
:: Condition: $$.v >= 1
:: SetValue:
    C: Individual: c1
    : Model: CM
    : note: created`);
      g.apply('T: Individual: t1\n: Model: TM\n: v: 2', 'authoring', 'feedx');
      const c = g.s.maybeByLabel('c1');
      const actor = c ? g.lbl(c.actor) : '—';
      return { pass: actor === 'engine', got: `актор c1: ${actor}`, want: 'engine (или актор модели)' };
    },
  },
  E7: {
    title: 'Локальные имена в выражениях (Let)',
    run() {
      const g = graph(OBS_MODEL('')); g.apply(obs(1, 0, 1));
      const r = g.q('Let($w, $($Model == "OM"), Count($w) + 1)', 'o1');
      return { pass: !r.err && String(r.v) === '2', got: r.err || JSON.stringify(r.v), want: '2' };
    },
  },
  E8: {
    title: 'IsUndefined по пути через неопределённую связь даёт «да», а не «неизвестно»',
    run() {
      const g = graph(`Concept: Individual: T
Relation: Individual: ref
: Range: T
Attribute: Individual: v
: DataType: Numeric
T: Model: TM
: Relation: ref
: Attribute: v`);
      g.apply('T: Individual: t1\n: Model: TM\n: v: 1');
      const a = g.q('IsUndefined(@.ref.v)', 't1'), b = g.q('IsDefined(@.ref.v)', 't1');
      return { pass: String(a.v) === '1' && String(b.v) === '0', got: `IsUndefined: ${a.err || JSON.stringify(a.v)}, IsDefined: ${b.err || JSON.stringify(b.v)}`, want: 'IsUndefined: "1", IsDefined: "0"' };
    },
  },
  E9: {
    title: '# внутри строкового литерала в выражении модели не начинает комментарий',
    run() {
      const g = graph(`Concept: Individual: T
Attribute: Individual: lab
: DataType: String
T: Model: TM
: Attribute: lab
:: SetValue: Concat("AKI", " #", "1")`);
      const ok = g.loaded.ok;
      const d = ok ? '' : (g.loaded.diagnostics || []).map(x => x.code).join(', ');
      return { pass: ok, got: ok ? 'загружено' : 'ошибка загрузки: ' + d, want: 'загружено' };
    },
  },
  E10: {
    title: 'Функции Median и Pow',
    run() {
      const g = graph(OBS_MODEL('')); g.apply(obs(1, 0, 1));
      const a = g.q('Median([1, 5, 2])', 'o1'), b = g.q('Pow(2, 3)', 'o1');
      return { pass: String(a.v) === '2' && String(b.v) === '8', got: `Median: ${a.err ? 'нет' : JSON.stringify(a.v)}; Pow: ${b.err ? 'нет' : JSON.stringify(b.v)}`, want: 'Median: 2; Pow: 8' };
    },
  },
  E11: {
    title: 'DateTime в неканоническом формате отвергается при записи (контроль, уже так)',
    run() {
      const g = graph(OBS_MODEL(''));
      const r = g.apply('O: Individual: o1\n: Model: OM\n: t: 2150-03-01T05:00:00Z');
      return { pass: !r.ok, got: r.ok ? 'принято' : 'отвергнуто: ' + (r.diagnostics || []).map(x => x.code).join(', '), want: 'отвергнуто' };
    },
  },
};

const only = process.argv.slice(2);
let fail = 0;
for (const [k, c] of Object.entries(checks)) {
  if (only.length && !only.includes(k)) continue;
  let r; try { r = c.run(); } catch (e) { r = { pass: false, got: 'исключение: ' + e.message, want: '' }; }
  if (!r.pass) fail++;
  LOG(`${r.pass ? 'PASS' : 'FAIL'} ${k}  ${c.title}\n       сейчас: ${r.got}\n       ожидается: ${r.want}`);
}
LOG(`\n${fail} из ${only.length || Object.keys(checks).length} не выполнены`);
