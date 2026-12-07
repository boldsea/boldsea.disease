// Profile of the AKI course model (v2.5) for the shared eval/ checks (document 12; document 13, D4).
// Here is everything the structure, counterfactual and timescales scripts know about the model vocabulary. A stage-two model
// gets its own profile with the same fields, and the script is run with --profile eval/profiles/<name>.cjs.
// unknown.cjs (Z5) and reference.cjs (Z9) check by AKI definitions and stay model-specific.
'use strict';
const { ms, num } = require('../lib.cjs');

const CREATININE = 'Model Creatinine', URINE = 'Model UrineOutput', RRT = 'Model RRT';

module.exports = {
  name: 'aki-course v2.5',

  // service individuals: leaves of the Cause closure that are not feed records
  clock: 'Sim Clock',
  settings: ['AKI Settings'],

  // stream records: individual concepts, record time, patient
  records: { concepts: ['Observation', 'Intervention'], time: ['observedAt', 'startedAt'], patient: 'patient' },

  // course case: concept, episode order, inferences, transition (property with nested ones) and birth
  case: {
    concept: 'AKICase',
    order: id => num(id.split(' N').pop()),
    outputs: ['stage', 'onsetAt', 'onsetNotBefore', 'resolvedAt', 'lastAbnormalAt', 'recoveryFrom', 'caseBaseline',
      'recRepeatScr', 'recReviewNephrotoxics', 'recRRTEvaluation', 'recMeasureWeight'],
    transition: 'stage',
    transitionChildren: ['stageObservedAt', 'recognizedAt', 'basis', 'recognitionDelay'],
    // clinical time of the transition, recognition moment, delay in seconds
    transitionTimes: { observed: 'stageObservedAt', recognized: 'recognizedAt', delay: 'recognitionDelay' },
    // birth: the record property naming the born case, and the event types it must rely on
    birth: { label: 'caseLabel', grounds: ['stageScr', 'stageUo', 'startedAt'] },
  },

  // Z4.4 / Z4.5: explicit grounds relations for a pick from a series — value matches the chosen one, relation is in Cause.
  // at: record model or 'case'; pick(g, relation) — expected value; when(g, individual) — when to check
  basisPairs: [
    { at: CREATININE, value: 'priorMin48h', relation: 'priorMinObservation', pick: (g, r) => g.cur(r, 'value') },
    { at: CREATININE, value: 'baselineMin7d', relation: 'baselineObservation', pick: (g, r) => g.cur(r, 'value') },
    { at: URINE, value: 'weightKg', relation: 'weightObservation', pick: (g, r) => g.cur(r, 'value') },
    { at: 'case', value: 'onsetNotBefore', relation: 'onsetBoundObservation', pick: (g, r) => g.cur(r, 'observedAt'),
      when: (g, c) => g.cur(c, 'onsetAt') !== undefined },
    { at: 'case', value: 'caseBaseline', relation: 'caseBaselineObservation', pick: (g, r) => g.cur(r, 'baseline') },
  ],

  // Z4 log, class 3: "inference ← grounds" pairs where old grounds in Cause are expected by the model design
  expectedStale: { 'recRepeatScr ← lastScrAt': 'рекомендация заморожена после разрешения случая (документ 12, З4.5)' },

  // Z6 (counterfactual.cjs): grounds relations, decisive inferences, window counters, feed record fields
  basisRelations: ['baselineObservation', 'priorMinObservation', 'weightObservation', 'onsetObservation', 'onsetScrObservation',
    'onsetUoObservation', 'onsetIntervention', 'onsetBoundObservation', 'caseBaselineObservation'],
  decisive: ['stageScr', 'baselineMin7d', 'priorMin48h', 'onsetAt', 'onsetNotBefore', 'caseBaseline', 'stage'],
  windowCounts: ['n48h', 'n7d'],
  feedFields: ['now', 'availableAt', 'observedAt', 'value', 'patient', 'setting', 'sourceRef', 'admittedAt', 'dischargedAt',
    'age', 'sex', 'icdVersion', 'code', 'startedAt', 'endedAt', 'drug'],

  // Z7 (timescales.cjs): properties that by design depend on feed time, and the clinical moments of the case
  clockDependent: ['now', 'recognizedAt', 'recognitionDelay', 'recRepeatScr', 'recReviewNephrotoxics',
    'recRRTEvaluation', 'recMeasureWeight', 'uoFrozen', 'nephrotoxicActive', 'episodeStatus',
    'availableAt', // the oracle substitutes observedAt
    'caseLabel', 'openCase'], // which positive observation gave birth to the case depends on the feed order
  clinicalTimes: ['onsetAt', 'onsetNotBefore', 'resolvedAt', 'lowerLimit', 'caseBaseline'],

  // Checks by AKI definitions (Z3 — transition and onset content, Z8 — episodes and attribution).
  // ctx: { P, records: Map(id → {model, t, patient}), v(section, key, example), o(...), evidOwner: Map }
  checkCase(g, c, ctx) {
    const { P, records, v, o, evidOwner } = ctx;
    const where = `${P}:${c}`;
    for (const s of g.hist(c, 'stage')) if (!(num(s.value) >= 1)) v('З3', `стадия ${s.value} (Д4: стадия только при свидетельствах ≥ 1)`, where);
    const on = ms(g.cur(c, 'onsetAt')), nb = ms(g.cur(c, 'onsetNotBefore')), res = ms(g.cur(c, 'resolvedAt'));
    if (on === undefined) v('З3', 'у случая нет onsetAt', where);
    if (nb !== undefined && on !== undefined && nb > on) v('З3', 'onsetNotBefore позже onsetAt', where);
    if (nb === undefined) o('З3 нет onsetNotBefore (нет отрицательного креатинина до начала)', 'нет', where);
    const val = g.live(c, 'onsetAt').pop();
    const ro = g.live(c, 'onsetObservation').pop(), ri = g.live(c, 'onsetIntervention').pop();
    if (val) {
      const okObs = ro && g.cur(ro.value, 'observedAt') === val.value;
      const okInt = ri && g.cur(ri.value, 'startedAt') === val.value;
      if (!okObs && !okInt) v('З4.4', 'onsetAt: не совпадает ни с onsetObservation, ни с onsetIntervention', where);
    }

    // Z8: attribution
    const ev = [...g.all(c, 'creatinineEvidence'), ...g.all(c, 'uoEvidence'), ...g.all(c, 'rrtEvidence')];
    for (const x of ev) {
      if (evidOwner.has(x) && evidOwner.get(x) !== c) v('З8', 'наблюдение в свидетельствах двух случаев', `${P}:${x}`);
      evidOwner.set(x, c);
      const info = records.get(x);
      if (!info) { v('З8', 'свидетельство — не наблюдение пациента', `${where} ${x}`); continue; }
      if (info.patient !== P) v('З8', 'свидетельство другого пациента', `${where} ${x}`);
      if (on !== undefined && (info.t < on || (res !== undefined && info.t > res)) && info.model !== RRT) v('З8', 'свидетельство вне интервала случая', `${where} ${x}`);
    }
    const noisy = ['creatinineEvidence', 'uoEvidence'].reduce((s, t) => s + g.hist(c, t).filter(e => e.deleted).length, 0);
    if (noisy) o('З8 шум Д11: удалённые события в истории отношений-свидетельств', 'событий', where, noisy);
    if (on !== undefined) for (const [id, info] of records) {
      if (info.t < on || (res !== undefined && info.t > res)) continue;
      if (info.model === CREATININE && g.cur(id, 'value') !== undefined && !ev.includes(id)) v('З8', 'креатинин в интервале случая не отнесён', `${where} ${id}`);
      if (info.model === URINE && num(g.cur(id, 'stageUo')) >= 1 && !ev.includes(id)) v('З8', 'отклоняющийся час диуреза в интервале не отнесён', `${where} ${id}`);
    }
  },

  checkPatient(g, cases, ctx) {
    const { P, records, v, o, evidOwner } = ctx;
    // episodes do not overlap, a repeat one comes after the end of the previous
    for (let i = 1; i < cases.length; i++) {
      const a = cases[i - 1], b = cases[i];
      const ra = ms(g.cur(a, 'resolvedAt')), ob = ms(g.cur(b, 'onsetAt')), lb = ms(g.cur(b, 'lowerLimit'));
      if (ra === undefined) v('З8', 'повторный случай при неразрешённом предыдущем', `${P}:${b}`);
      else {
        if (ob !== undefined && ob <= ra) v('З8', 'повторный случай начался не позже конца предыдущего', `${P}:${b}`);
        if (lb !== ra) v('З8', 'lowerLimit повторного ≠ resolvedAt предыдущего', `${P}:${b}`);
      }
      o('З8 повторные эпизоды', `N${i + 1}`, `${P}`);
    }
    // positive observation in an admission outside all cases
    const adm = ms(g.cur(P, 'admittedAt'));
    for (const [id, info] of records) {
      const pos = (info.model === CREATININE && num(g.cur(id, 'stageScr')) >= 1) || (info.model === URINE && num(g.cur(id, 'stageUo')) >= 1);
      if (!pos || !(info.t > adm)) continue;
      if (!evidOwner.has(id)) o('З8 положительное наблюдение после поступления вне случаев', info.model, `${P}:${id}`);
    }
  },
};
