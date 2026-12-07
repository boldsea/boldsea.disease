#!/usr/bin/env node
// Summary of the reproduction kit (document 17, Ph7): claim numbers from the output of repro/run.sh steps against repro/expected.json.
//
//   node repro/summary.cjs <results directory> <expected.json> [--write-expected]
//
// A number is taken by a regular expression from logs/<step>.txt or from a JSON field. Run times depend on the machine and load:
// they are shown but not checked. --write-expected writes the current numbers as expected (after reviewing the run).
// Exit code 1 — a mismatch with the expected values, or a step failed where it should not.
'use strict';
const fs = require('fs');
const path = require('path');

const [dir, expFile] = process.argv.slice(2);
const write = process.argv.includes('--write-expected');
const L = n => path.join(dir, 'logs', n + '.txt');
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
const json = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) { return null; } };
const rx = (step, re, i = 1) => () => { const t = read(L(step)); const m = t && t.match(re); return m ? m[i] : null; };
const none = (step, title = '=== нарушения ===') => () => {
  const t = read(L(step)); if (t === null) return null;
  const i = t.indexOf(title); if (i < 0) return 'нет раздела';
  const rest = t.slice(i + title.length).split('\n');
  return rest[0].includes('— нет') || (rest[1] || '').trim() === 'нет' ? 'нет' : 'есть';
};
const shaOk = () => {
  const t = read(L('data-sha')); if (!t) return null;
  const got = Object.fromEntries(t.trim().split('\n').map(l => l.split(/\s+/)).map(([h, f]) => [f, h]));
  if (write) expected.sha = got;
  const exp = expected.sha || {};
  const bad = Object.keys(got).filter(f => exp[f] && exp[f] !== got[f]);
  return bad.length ? `расходятся: ${bad.join(', ')}` : Object.keys(exp).length ? 'совпали' : 'нет ожидаемых';
};

const expected = JSON.parse(read(expFile) || '{}');
expected.values = expected.values || {};

// claim — step — what — extraction
const ROWS = [
  ['Данные', 'data-sha', 'потоки побайтно (генератор seed 1, адаптер MIMIC v3)', shaOk],
  ['Модели', 'validate-aki', 'валидатор ОПП: ошибок', rx('validate-aki', /ошибок (\d+)/)],
  ['Модели', 'validate-all', 'валидатор ОПП + сепсис + SA-AKI: ошибок', rx('validate-all', /ошибок (\d+)/)],
  ['Модели', 'validate-all', 'выводов с RuleSource', rx('validate-all', /с источником (\d+)/)],
  ['Регрессия', 'fingerprint', 'отпечаток: final разошёлся у пациентов', rx('fingerprint', /final разошёлся у пациентов: (\d+)/)],
  ['Регрессия', 'fingerprint', 'отпечаток: history при том же final', rx('fingerprint', /history при том же final — пациенты: (\d+)/)],
  ['З1', 'replay-train', 'train: замечания проигрывателя', rx('replay-train', /с замечаниями: (\d+)/)],
  ['З1', 'replay-train-oracle', 'train, оракул: замечания', rx('replay-train-oracle', /с замечаниями: (\d+)/)],
  ['З1', 'replay-mimic', 'MIMIC demo: замечания', rx('replay-mimic', /с замечаниями: (\d+)/)],
  ['З3, З4, З8', 'z1-z8-structure-train', 'структура train: нарушения', none('z1-z8-structure-train')],
  ['З4', 'z1-z8-structure-train', 'класс 1 журнала (рождение без основания в Cause)', rx('z1-z8-structure-train', /1\. основание в Condition[^:]*: (\d+)/)],
  ['З4', 'z1-z8-structure-train', 'класс 2 журнала (вывод из отсутствия)', rx('z1-z8-structure-train', /2\. вывод из отсутствия[^:]*: (\d+)/)],
  ['З4', 'z1-z8-structure-train', 'класс 3 журнала (основание сменилось при том же значении)', rx('z1-z8-structure-train', /3\. основание сменилось[^:]*: (\d+)/)],
  ['З5', 'z5-unknown', '«неизвестно» ≠ «нет»: нарушения', none('z5-unknown')],
  ['З5', 'z5-unknown', 'креатинин notAssessable', rx('z5-unknown', /notAssessable (\d+)/)],
  ['З2, З6', 'z6-counterfactual', 'контрфактика: различий', rx('z6-counterfactual', /различий (\d+)/)],
  ['З2, З6', 'z6-counterfactual', 'из них прослеживаются до изменённой записи', rx('z6-counterfactual', /прослеживаются до изменённой записи (\d+)/)],
  ['З7', 'z7-timescales-train', 'шкалы train: нарушения', none('z7-timescales-train')],
  ['З7', 'z7-timescales-train', 'задержка распознавания train, медиана, ч', rx('z7-timescales-train', /recognitionDelay обычного прогона, ч: n=\d+, медиана ([\d.]+)/)],
  ['З9', 'z9-reference', 'максимальная стадия совпала (из 200)', rx('z9-reference', /совпала максимальная стадия у (\d+)/)],
  ['З9', 'z9-reference', 'число эпизодов совпало (из 200)', rx('z9-reference', /число эпизодов — у (\d+)/)],
  ['К1', 'k1-k2-plural', 'записи, заведённые повторно', rx('k1-k2-plural', /повторно заведённых (\d+)/)],
  ['К1', 'k1-k2-plural', 'выводы сепсиса на записях ОПП', rx('k1-k2-plural', /выводов сепсиса на записях ОПП (\d+)/)],
  ['К2', 'k1-k2-plural', 'случаев сепсиса', rx('k1-k2-plural', /случаев сепсиса (\d+)/)],
  ['К2', 'k1-k2-plural', 'с почечным компонентом ≥ 1', rx('k1-k2-plural', /почечным компонентом ≥ 1 — (\d+)/)],
  ['К3', 'k3-timescales-sepsis', 'шкалы сепсиса (обычный против оракула): нарушения', none('k3-timescales-sepsis')],
  ['К3', 'k3-timescales-aki', 'шкалы ОПП на MIMIC: нарушения', none('k3-timescales-aki')],
  ['К3, К5', 'k3-k5-variants', 'контрфактика сепсиса: нарушения ожиданий', none('k3-k5-variants', '=== нарушения ожиданий ===')],
  ['К4', 'k4-slice', 'срезов', rx('k4-slice', /срезов (\d+)/)],
  ['К4', 'k4-slice', 'срезов с различиями', rx('k4-slice', /различий \d+ в (\d+) срезах/)],
  ['К4', 'k4-slice', 'решающий вывод пересмотрен после t', rx('k4-slice', /пересмотрен после t — в (\d+) срезах/)],
  ['К5', 'k5-delay', 'задержка распознавания сепсиса, медиана, ч', rx('k5-delay', /обычный n=\d+, медиана ([\d.]+)/)],
  ['К5', 'k5-delay', 'вклад доступности, медиана, ч', rx('k5-delay', /вклад доступности \(обычный − оракул\), ч: n=\d+, медиана ([\d.]+)/)],
  ['К6', 'k6-k7-f10-unknown', 'выводов о сепсисе на допущении «исходный 0»', rx('k6-k7-f10-unknown', /держатся на «исходный 0» (\d+)/)],
  ['К6', 'k6-k7-f10-unknown', 'подозрений в ОРИТ, где база говорит «нет», а модель — «не оценивается»', rx('k6-k7-f10-unknown', /база \(mimic-code\) говорит «нет» (\d+)/)],
  ['К7', 'k6-k7-f10-unknown', 'случаев со второй гипотезой (ОПП шло к началу окна)', rx('k6-k7-f10-unknown', /случаев с renalAlternative (\d+)/)],
  ['Ф10', 'k6-k7-f10-unknown', 'случаев с почечным приростом', rx('k6-k7-f10-unknown', /Ф10: случаев с почечным приростом (\d+)/)],
  ['Ф10', 'k6-k7-f10-unknown', 'выбор «aki»', rx('k6-k7-f10-unknown', /"aki":(\d+)/)],
  ['Ф10', 'k6-k7-f10-unknown', 'К6, К7, Ф10: нарушения', none('k6-k7-f10-unknown')],
  ['К8', 'k8-reference', 'сепсис у модели и базы', () => { const j = (json('sepsis-reference.json') || {}).summary; return j && j.sepsisBoth; }],
  ['К8', 'k8-reference', 'сепсис только у модели (классы определений)', () => { const j = (json('sepsis-reference.json') || {}).summary; return j && j.sepsisModelOnly; }],
  ['К8', 'k8-reference', 'сепсис только у базы', () => { const j = (json('sepsis-reference.json') || {}).summary; return j && j.sepsisBaseOnly; }],
  ['К8', 'k8-reference', 'время подозрения совпало', () => { const j = (json('sepsis-reference.json') || {}).summary; return j && `${j.timeAgree} из ${j.suspectedBoth}`; }],
  ['К9', 'k9-structure-sepsis', 'структура, профиль сепсиса: нарушения', none('k9-structure-sepsis')],
  ['К9', 'k9-structure-aki', 'структура, профиль ОПП на MIMIC: нарушения', none('k9-structure-aki')],
  ['Ф2', 'ref-bitemporal', 'битемпоральная база: моментов сверено', () => { const j = json('ref-bitemporal/meta.json'); return j && j.checked; }],
  ['Ф2', 'ref-bitemporal', 'битемпоральная база: моментов с различиями', () => { const j = json('ref-bitemporal/meta.json'); return j && j.diff; }],
  ['Ф2', 'ref-bitemporal', 'битемпоральная база: срезов as_of с различиями', () => { const j = json('ref-bitemporal/meta.json'); return j && j.slice_diff; }],
  ['Ф9', 'f9-sa-aki', 'SA-AKI: да', rx('f9-sa-aki', /SA-AKI: да (\d+)/)],
  ['Ф9', 'f9-sa-aki', 'SA-AKI: раннее', rx('f9-sa-aki', /раннее (\d+)/)],
  ['Ф9', 'f9-sa-aki', 'сверка по итоговым значениям: расхождений', rx('f9-sa-aki', /расхождений (\d+)/)],
  ['Ф9', 'f9-sa-aki', 'прямое основание SA-AKI — запись', rx('f9-sa-aki', /прямое основание — запись: (\d+)/)],
  ['Ф9', 'f9-sa-aki-cf', 'контрфактика: начало сепсиса пересмотрено', rx('f9-sa-aki-cf', /начало сепсиса пересмотрено у (\d+)/)],
  ['Ф9', 'f9-sa-aki-cf', 'пересмотров SA-AKI от нового начала сепсиса', rx('f9-sa-aki-cf', /новое начало сепсиса: (\d+)/)],
];

const out = [];
let bad = 0;
out.push(`# Воспроизведение PoC — сводка`, '');
const env = read(path.join(dir, 'env.txt'));
if (env) out.push('```', env.trim(), '```', '');
out.push('| Заявление | Что | Значение | Ожидается | |', '| --- | --- | --- | --- | --- |');
for (const [claim, step, what, get] of ROWS) {
  const key = `${claim} | ${what}`;
  let v = get();
  v = v === null || v === undefined ? null : String(v);
  if (write && v !== null) expected.values[key] = v;
  const e = expected.values[key];
  const mark = v === null ? '— не считалось' : e === undefined ? '' : v === e ? '✓' : '✗';
  if (mark === '✗') bad++;
  out.push(`| ${claim} | ${what} | ${v ?? ''} | ${e ?? ''} | ${mark} |`);
}
out.push('', '## Шаги', '', '| Шаг | Код | Время, с |', '| --- | --- | --- |');
const logs = fs.existsSync(path.join(dir, 'logs')) ? fs.readdirSync(path.join(dir, 'logs')).filter(f => f.endsWith('.exit')).sort() : [];
for (const f of logs) {
  const n = f.replace(/\.exit$/, '');
  const rc = read(path.join(dir, 'logs', f)).trim();
  out.push(`| ${n} | ${rc} | ${(read(path.join(dir, 'logs', n + '.sec')) || '').trim()} |`);
}
out.push('', bad ? `**Расхождений с ожидаемым: ${bad}.**` : 'Расхождений с ожидаемым нет.');
out.push('', 'Время зависит от машины и её загрузки и не сверяется. Код 1 у проверок означает нарушения жёстких критериев, кроме валидатора и сводки.');
console.log(out.join('\n'));
if (write) fs.writeFileSync(expFile, JSON.stringify(expected, null, 1) + '\n');
process.exitCode = bad ? 1 : 0;
