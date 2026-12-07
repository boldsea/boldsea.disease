#!/usr/bin/env node
// Performance measurement on the short sets bench/data/*.jsonl.
//
//   node bench/run.cjs --label v2 [--model …] [--init …] [--jobs 4] [--sets mimic-s,train-s,mimic-long] [--base v2] [-- <replay.cjs arguments>]
//
// For each set: replayer → bench/out/<label>/<set>/, "no future" check, time.
// --base <label> — compare the final state with an earlier measurement: by exports (bench/compare.cjs), or if they are not
// available locally — by the fingerprint bench/out/<base>/fingerprint.json (bench/fingerprint.cjs).
// The result is written to bench/out/<label>/timing.json and fingerprint.json (both in git). Time per patient — meta.wallMs from the export.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.dirname(__dirname);
const argv = process.argv.slice(2);
const dd = argv.indexOf('--');
const own = dd < 0 ? argv : argv.slice(0, dd), pass = dd < 0 ? [] : argv.slice(dd + 1);
const opt = (k, d) => { const i = own.indexOf(k); return i < 0 ? d : own[i + 1]; };
const label = opt('--label');
if (!label) { console.error('--label required'); process.exit(2); }
const model = opt('--model', 'model/aki-course.bsl'), init = opt('--init', 'model/aki-init.bsl');
const jobs = opt('--jobs', '4'), sets = opt('--sets', 'mimic-s,train-s,mimic-long').split(','), base = opt('--base');
const sh = (args, out) => spawnSync('node', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });

const res = { label, model, init, jobs: +jobs, pass, at: new Date().toISOString(), sets: {} };
let bad = 0;
for (const set of sets) {
  const stream = `bench/data/${set}.jsonl`, out = `bench/out/${label}/${set}`;
  fs.rmSync(path.join(ROOT, out), { recursive: true, force: true });
  const t0 = Date.now();
  const r = sh(['replayer/replay.cjs', '--stream', stream, '--out', out, '--model', model, '--init', init, '--jobs', jobs, '--label', label, ...pass]);
  const wall = Date.now() - t0;
  const c = sh(['replayer/check-export.cjs', out, '--stream', stream]);
  const per = {};
  let rej = 0, fut = 0, events = 0;
  for (const f of fs.readdirSync(path.join(ROOT, out)).filter(f => f.endsWith('.json') && f !== 'manifest.json')) {
    const x = JSON.parse(fs.readFileSync(path.join(ROOT, out, f), 'utf8'));
    res.engine = res.engine || { commit: x.meta.engineCommit, builtAt: x.meta.engineBuiltAt };
    per[x.meta.patient] = x.meta.wallMs; rej += x.rejections.length; fut += x.futureViolations.length; events += x.meta.events;
  }
  const cpu = Object.values(per).reduce((a, b) => a + b, 0);
  const ok = r.status === 0 && c.status === 0 && !rej && !fut;
  if (!ok) bad++;
  res.sets[set] = { wallMs: wall, sumPatientMs: cpu, patients: Object.keys(per).length, events, rejections: rej, futureViolations: fut, replayExit: r.status, checkExit: c.status, perPatientMs: per };
  console.log(`${set.padEnd(11)} ${String(Object.keys(per).length).padStart(3)} пац.  ${(wall / 1000).toFixed(1).padStart(7)} с по часам  ${(cpu / 1000).toFixed(1).padStart(7)} с сумма  ${String(events).padStart(7)} событий  отклонений ${rej}, «будущее» ${fut}${ok ? '' : '  ← ОШИБКА'}`);
  if (!ok) console.log((r.stderr || '').slice(-2000) + (c.stdout || '').slice(-1000));
}
fs.writeFileSync(path.join(ROOT, `bench/out/${label}/timing.json`), JSON.stringify(res, null, 1));
const fp = sh(['bench/fingerprint.cjs', 'make', `bench/out/${label}/fingerprint.json`, ...sets.map(s => `${s}=bench/out/${label}/${s}`), '--label', label]);
if (fp.status !== 0) { console.log('отпечаток не записан: ' + (fp.stderr || '').slice(-500)); bad++; }

if (base) {
  const local = sets.filter(s => fs.existsSync(path.join(ROOT, `bench/out/${base}/${s}`)));
  for (const set of local) {
    console.log(`\n=== ${set}: ${base} → ${label}`);
    const c = sh(['bench/compare.cjs', `bench/out/${base}/${set}`, `bench/out/${label}/${set}`, '--quiet']);
    process.stdout.write(c.stdout);
  }
  const rest = sets.filter(s => !local.includes(s));
  if (rest.length) {
    const f = `bench/out/${base}/fingerprint.json`;
    if (!fs.existsSync(path.join(ROOT, f))) console.log(`\nнет ни экспортов, ни отпечатка ${base} для: ${rest.join(', ')}`);
    else { console.log(`\nпо отпечатку ${f}:`); process.stdout.write(sh(['bench/fingerprint.cjs', 'check', f, ...rest.map(s => `${s}=bench/out/${label}/${s}`)]).stdout); }
  }
}
process.exit(bad ? 1 : 0);
