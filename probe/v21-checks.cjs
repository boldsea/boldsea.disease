// Probes of the v2.1 edits (document 08) that the short sets do not cover: F11 tolerance, F6 availability gate,
// F8 permissions, O1/O4 case birth.  node probe/v21-checks.cjs [model] [init]
'use strict';
const path = require('path');
const R = require('../replayer/replay.cjs');
const P = path.resolve(__dirname, '..');
const model = process.argv[2] || P + '/model/aki-course.bsl';
const init = process.argv[3] || P + '/model/aki-init.bsl';
const eng = R.loadEngine();
const ctx = R.buildContext({ stream: __filename, model, init, tick: 3600, set: {}, oracle: false, label: 'probe', ticksFrom: 'admission' });
let fail = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fail++; };
const last = (res, base, type) => { const e = res.events.filter(e => e.base === base && e.type === type && !e.deleted); return e.length ? e[e.length - 1].value : undefined; };
const pat = (id, adm, dis) => ({ patient: id, model: 'Model Patient', admittedAt: adm, dischargedAt: dis });
const scr = (p, n, t, v, avail) => ({ patient: p, model: 'Model Creatinine', id: `scr-${p}-${n}`, observedAt: t, availableAt: avail || t, setting: 'inpatient', sourceRef: 'probe', value: v });

// F11: a rise of 0.3 in binary arithmetic (1.2 − 0.9 = 0.2999…)
{
  const r = R.runPatient(eng, ctx, 'T1', [pat('T1', '2150-01-01T00:00:00.000Z', '2150-01-04T00:00:00.000Z'),
    scr('T1', 1, '2150-01-01T06:00:00.000Z', 0.9), scr('T1', 2, '2150-01-02T06:00:00.000Z', 1.2)]);
  ok(String(last(r, 'scr-T1-2', 'absRiseMet')) === '1' || last(r, 'scr-T1-2', 'absRiseMet') === true, 'F11: 0,9 → 1,2 за 24 ч — absRiseMet = ' + last(r, 'scr-T1-2', 'absRiseMet'));
  ok(String(last(r, 'scr-T1-2', 'stageScr')) === '1', 'F11: stageScr = ' + last(r, 'scr-T1-2', 'stageScr'));
  ok(r.summary.cases.length === 1 && r.summary.cases[0].case === 'AKI T1 N1', 'O1/O4: случай AKI T1 N1 рождён, ' + JSON.stringify(r.summary.cases));
  ok(last(r, 'AKI T1 N1', 'patient') === 'T1', 'O4: patient случая = ' + last(r, 'AKI T1 N1', 'patient'));
  ok(!r.events.some(e => e.type === 'patientLabel'), 'O4: событий patientLabel нет');
  ok(r.rejections.length === 0, 'нет отклонений: ' + JSON.stringify(r.rejections).slice(0, 200));
}
// F6: urine output and weight with availableAt < observedAt are rejected
{
  const r = R.runPatient(eng, ctx, 'T2', [pat('T2', '2150-01-01T00:00:00.000Z', '2150-01-02T00:00:00.000Z'),
    { patient: 'T2', model: 'Model UrineOutput', id: 'uo-T2-1', observedAt: '2150-01-01T10:00:00.000Z', availableAt: '2150-01-01T09:00:00.000Z', sourceRef: 'probe', value: 50 },
    { patient: 'T2', model: 'Model Weight', id: 'w-T2-1', observedAt: '2150-01-01T10:00:00.000Z', availableAt: '2150-01-01T09:00:00.000Z', sourceRef: 'probe', value: 70 }]);
  const errs = JSON.stringify(r.rejections);
  ok(r.rejections.length >= 2 && /VALUE_CONDITION/.test(errs), 'F6: отклонено записей ' + r.rejections.length + (/VALUE_CONDITION/.test(errs) ? ' (E_VALUE_CONDITION)' : ' ' + errs.slice(0, 200)));
}
// F8: a case may be created only by a packet from feed; clock — not
{
  const s = new eng.EventFlowStorage('aki-perm');
  const q = console.log; console.log = () => {};
  const c = (t, mode, actor) => { if (actor) s.actor = s.maybeByLabel(actor).id; return s.commitSemanticBslFlowV1Packet(t, { genesisMeta: eng.meta, mode }); };
  try {
    c(ctx.modelText, 'replay'); c(ctx.initText, 'replay');
    c('Patient: Individual: T3\n: Model: Model Patient\n: admittedAt: 2150-01-01T00:00:00.000Z', 'authoring', 'feed');
    var rc = c('AKICase: Individual: AKI T3 N9\n: Model: Model AKICase\n: patient: T3', 'authoring', 'clock');
    var rf = c('AKICase: Individual: AKI T3 N8\n: Model: Model AKICase\n: patient: T3', 'authoring', 'feed');
    var rr = c('RuleSource: Individual: R-probe\n: Model: Model RuleSource', 'authoring', 'feed');
  } finally { console.log = q; }
  ok(!rc.ok && /PERMISSION/.test(JSON.stringify(rc)), 'F8: clock создаёт AKICase → ' + (rc.ok ? 'принято' : JSON.stringify(rc.errors || rc).match(/E_[A-Z_]+/)));
  ok(rf.ok, 'F8: feed создаёт AKICase → ' + (rf.ok ? 'принято' : JSON.stringify(rf.errors || rf).slice(0, 200)));
  ok(!rr.ok, 'F8: feed создаёт RuleSource → ' + (rr.ok ? 'принято' : JSON.stringify(rr.errors || rr).match(/E_[A-Z_]+/)));
}
console.log(fail ? `\nпровалов: ${fail}` : '\nвсе пробы прошли');
process.exit(fail ? 1 : 0);
