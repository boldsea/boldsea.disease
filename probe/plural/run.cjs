#!/usr/bin/env node
// Plurality probe (document 14, R0): AKI model v2.5 and a second model (renal-probe.bsl) on one graph.
//
//   node probe/plural/run.cjs [--sets mimic-s,train-s,mimic-long] [--base v2.5-eng7ebc] [--jobs 4]
//
// 1. Stream bench/data/<set>.jsonl + one Model ProbeTrigger per patient: startedAt — admission,
//    availableAt — availability of the first creatinine after admission (a moment when a tick already exists: the clock grid
//    does not change). Patients without such a creatinine are left without a trigger.
// 2. Run replay.cjs --with probe/plural/renal-probe.bsl → out/probe-plural/<set>/.
// 3. Non-interference: events of the AKI model match the fingerprint bench/out/<base>/fingerprint.json
//    (fingerprint.cjs --ignore-models — without events of the second model).
// 4. Shared grounds: observations in renalEvidence of the second model and in creatinineEvidence of the AKI case are the same
//    events; the Cause of the second model's inference reaches the feed records of these observations and the AKI inferences.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const { load, closure, tally } = require(path.join(ROOT, 'eval/lib.cjs'));

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const sets = opt('--sets', 'mimic-s,train-s,mimic-long').split(','), base = opt('--base', 'v2.5-eng7ebc'), jobs = opt('--jobs', '4');
const PROBE_MODELS = ['Model ProbeTrigger', 'Model RenalProbe'];
const OUT = path.join(ROOT, 'out/probe-plural');
fs.mkdirSync(OUT, { recursive: true });
const node = args => spawnSync('node', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });

let bad = 0;
const T = tally(), V = tally();
const C = { patients: 0, probeCases: 0, withRenal: 0, sharedWithAki: 0, causeToSharedFeed: 0, causeToAki: 0, akiBefore: 0 };

for (const set of sets) {
  // 1. stream with triggers
  const recs = fs.readFileSync(path.join(ROOT, `bench/data/${set}.jsonl`), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
  const adm = new Map(recs.filter(r => r.model === 'Model Patient').map(r => [r.patient, r.admittedAt]));
  const trig = new Map();
  for (const r of recs) {
    if (r.model !== 'Model Creatinine' || !(r.observedAt > adm.get(r.patient))) continue;
    const t = trig.get(r.patient);
    if (!t || r.availableAt < t.availableAt) trig.set(r.patient, { availableAt: r.availableAt });
  }
  const extra = [...trig].map(([p, t]) => ({ model: 'Model ProbeTrigger', id: `pt-${p}`, patient: p, availableAt: t.availableAt, startedAt: adm.get(p) }));
  const stream = path.join(OUT, `${set}.jsonl`);
  fs.writeFileSync(stream, [...recs, ...extra].map(r => JSON.stringify(r)).join('\n') + '\n');

  // 2. run of the two models
  const dir = path.join(OUT, set);
  fs.rmSync(dir, { recursive: true, force: true });
  const r = node(['replayer/replay.cjs', '--stream', stream, '--out', dir, '--with', 'probe/plural/renal-probe.bsl', '--jobs', jobs, '--label', 'probe-plural']);
  const tail = (r.stdout || '').trim().split('\n').pop();
  console.log(`${set}: триггеров ${extra.length}; ${tail}`);
  if (r.status !== 0) { console.log((r.stderr || '').slice(-3000)); bad++; continue; }

  // 3. non-interference
  const fp = node(['bench/fingerprint.cjs', 'check', `bench/out/${base}/fingerprint.json`, `${set}=${path.relative(ROOT, dir)}`, '--ignore-models', PROBE_MODELS.join(',')]);
  process.stdout.write(fp.stdout.split('\n').map(l => '  ' + l).join('\n') + '\n');
  if (fp.status !== 0) bad++;

  // 4. shared grounds
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'manifest.json')) {
    const g = load(path.join(dir, f));
    const P = g.patient;
    C.patients++;
    if (g.rejections.length) V.inc('отклонённые записи', `${P}: ${JSON.stringify(g.rejections[0].errors).slice(0, 200)}`);
    // observations are not duplicated: one Individual event per record
    const ind = tally();
    for (const e of g.individuals) ind.inc(e.id);
    for (const [k, x] of ind.entries()) if (x.n > 1) V.inc('индивид записан дважды', `${P}:${k}`);
    // event model of the second model
    for (const e of g.events) if (e.model === 'Model RenalProbe' || e.model === 'Model ProbeTrigger') T.inc(`события второй модели: ${e.model} | ${e.actor}`);
    const pcs = g.of('RenalProbeCase');
    const aki = g.of('AKICase');
    if (trig.has(P) && pcs.length !== 1) V.inc('у пациента с триггером не один случай второй модели', `${P}: ${pcs.length}`);
    const akiEv = new Set(aki.flatMap(c => g.all(c, 'creatinineEvidence')));
    for (const c of pcs) {
      C.probeCases++;
      const ev = g.all(c, 'renalEvidence');
      const score = g.cur(c, 'renalScore');
      T.inc(`renalScore = ${score}`);
      if (g.cur(c, 'akiBeforeProbe') === 'true' || g.cur(c, 'akiBeforeProbe') === true) C.akiBefore++;
      if (!ev.length) continue;
      C.withRenal++;
      const shared = ev.filter(x => akiEv.has(x));
      if (shared.length) C.sharedWithAki++;
      // the Cause of the second model's inference reaches the feed record of the shared observation
      const worst = g.live(c, 'renalWorstObservation').pop();
      const sc = g.live(c, 'renalScore').pop();
      if (worst && sc) {
        const cl = closure(g, sc.id);
        const feedOf = new Set([...cl].map(id => g.byId.get(id)).filter(x => x && x.actor === 'feed').map(x => x.base));
        const staleRel = sc.cause.some(id => { const x = g.byId.get(id); return x && x.type === 'renalWorstObservation' && x.deleted; });
        const modelOf = new Map(g.individuals.map(x => [x.id, x.model]));
        const anyScr = [...feedOf].some(b => modelOf.get(b) === 'Model Creatinine');
        if (feedOf.has(worst.value)) C.causeToSharedFeed++;
        else if (staleRel) T.inc('Cause renalScore — на прежнем выборе: значение не изменилось (журнал З4, класс 3)', `${P}:${c}`);
        else if (anyScr) V.inc('Cause renalScore доходит до креатинина, но не до выбранного', `${P}:${c}`);
        else V.inc('Cause renalScore не доходит ни до одной записи креатинина', `${P}:${c}`);
        if (akiEv.has(worst.value)) T.inc('renalWorstObservation — свидетельство случая ОПП');
      }
      const ak = g.live(c, 'akiCase').pop();
      if (ak) {
        const cl = closure(g, ak.id);
        const toAki = [...cl].some(id => { const x = g.byId.get(id); return x && x.model === 'Model AKICase'; });
        if (toAki) C.causeToAki++; else T.inc('Cause akiCase без событий модели ОПП (чтение в выражении, см. журнал З4)', `${P}:${c}`);
      } else if (aki.length) V.inc('случай ОПП есть, а akiCase не выведен', `${P}:${c}`);
    }
  }
}

console.log(`\nпациентов ${C.patients}; случаев второй модели ${C.probeCases}; с креатинином после триггера ${C.withRenal}; из них с наблюдениями, общими со свидетельствами случая ОПП, ${C.sharedWithAki}; Cause renalScore доходит до записи выбранного наблюдения ${C.causeToSharedFeed}; Cause akiCase содержит события модели ОПП ${C.causeToAki}; ОПП началось до триггера ${C.akiBefore}`);
T.print('\n=== наблюдения ===');
V.print('\n=== нарушения ===');
process.exit(bad || V.size ? 1 : 0);
