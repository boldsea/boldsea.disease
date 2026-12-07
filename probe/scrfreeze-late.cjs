// Late result and freezing of creatinine windows (scrFrozen).
// scr-2 (day 1) is already computed from scr-1; scr-3 is drawn between them (day 0.5), but available 30 h after scr-2.
// Without freezing or with horizon > 30 h scr-2 is revised: the 48 h minimum is scr-3. With horizon < 30 h — not.
//   node probe/scrfreeze-late.cjs <model> <init>
'use strict';
const path = require('path');
const R = require('../replayer/replay.cjs');
const [model, init] = process.argv.slice(2);
const eng = R.loadEngine();
const ctx = R.buildContext({ stream: __filename, model: path.resolve(model), init: path.resolve(init), tick: 3600, set: {}, oracle: false, label: 'probe', ticksFrom: 'admission' });
const scr = (n, t, v, a) => ({ patient: 'L1', model: 'Model Creatinine', id: 'scr-L1-' + n, observedAt: t, availableAt: a || t, setting: 'inpatient', sourceRef: 'probe', value: v });
const r = R.runPatient(eng, ctx, 'L1', [
  { patient: 'L1', model: 'Model Patient', admittedAt: '2150-01-01T00:00:00.000Z', dischargedAt: '2150-01-05T00:00:00.000Z' },
  scr(1, '2150-01-01T06:00:00.000Z', 0.8), scr(2, '2150-01-02T06:00:00.000Z', 1.3),
  scr(3, '2150-01-01T18:00:00.000Z', 0.6, '2150-01-03T12:00:00.000Z')]);
const vals = (b, t) => r.events.filter(e => e.base === b && e.type === t).map(e => e.value);
console.log('scr-2 priorMinObservation:', vals('scr-L1-2', 'priorMinObservation').join(' → '), '| rise48h:', vals('scr-L1-2', 'rise48h').join(' → '),
  '| scrFrozen:', vals('scr-L1-2', 'scrFrozen').join(',') || '—', '| отклонений:', r.rejections.length);
