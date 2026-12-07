// Profile of the Sepsis-3 v1 model (model/sepsis.bsl) for the shared eval/ checks (document 14, R3, K9).
// The model shares one graph with the AKI model: the export contains its events too. This profile describes sepsis only;
// AKI inferences are checked by the aki.cjs profile on the same export.
//
// Design: suspicion and SOFA in the window are inferences on the antibiotic record (like stageScr on creatinine in AKI),
// the SepsisCase case is per patient, born by a package from the antibiotic whose sepsisStatus = met.
'use strict';
const { ms } = require('../lib.cjs');

const ABX = 'Model Antibiotic';
const score = prop => (g, r) => g.cur(r, prop);

module.exports = {
  name: 'sepsis v1',

  clock: 'Sim Clock',
  settings: ['AKI Settings', 'Sepsis Settings'],

  records: { concepts: ['Observation', 'Intervention'], time: ['observedAt', 'startedAt'], patient: 'patient' },

  case: {
    concept: 'SepsisCase',
    order: () => 0,
    outputs: ['onsetSuspicion', 'sepsisOnsetAt', 'sofaDelta', 'dependsOnAssumedBaseline', 'renalAlternative',
      'sofaDeltaWithoutRenal', 'sepsisWithoutRenal', 'renalBySepsis', 'renalAlternativeEnded', 'renalAttribution',
      'sofaDeltaAttributed', 'sepsisUnderAttribution'],
    // transition — sepsis onset; its value is the clinical time (suspicion time)
    transition: 'sepsisOnsetAt',
    transitionChildren: ['sepsisRecognizedAt', 'sepsisRecognitionDelay'],
    transitionTimes: { recognized: 'sepsisRecognizedAt', delay: 'sepsisRecognitionDelay' },
    birth: { label: 'sepsisLabel', grounds: ['sepsisStatus'] },
  },

  // component score = score of the chosen (worst / best before the window) observation; relation is in Cause
  basisPairs: [
    { at: ABX, value: 'sofaCoag', relation: 'worstPlatelets', pick: score('coagScore') },
    { at: ABX, value: 'sofaLiver', relation: 'worstBilirubin', pick: score('liverScore') },
    { at: ABX, value: 'sofaResp', relation: 'worstGas', pick: score('respScore') },
    { at: ABX, value: 'sofaCns', relation: 'worstGcs', pick: score('cnsScore') },
    { at: ABX, value: 'baseCoag', relation: 'baseCoagObservation', pick: score('coagScore') },
    { at: ABX, value: 'baseLiver', relation: 'baseLiverObservation', pick: score('liverScore') },
    { at: ABX, value: 'baseResp', relation: 'baseGasObservation', pick: score('respScore') },
    { at: ABX, value: 'baseCns', relation: 'baseGcsObservation', pick: score('cnsScore') },
    { at: ABX, value: 'suspicionAt', relation: 'cultureBefore', pick: (g, r) => g.cur(r, 'observedAt'),
      when: (g, a) => g.cur(a, 'cultureBefore') !== undefined },   // culture after — suspicion time = startedAt
    { at: 'Model PaO2', value: 'pfRatio', relation: 'fio2Observation',
      pick: (g, r) => undefined },   // only presence of the relation in Cause; the value is a ratio of two numbers
    { at: 'case', value: 'sepsisOnsetAt', relation: 'onsetSuspicion', pick: score('suspicionAt') },
  ],

  expectedStale: {},
  // inferences with grounds in Condition (class 1 of the Z4 log): case birth and inIcu (Condition: suspicion exists)
  conditionGrounded: ['sepsisLabel', 'openSepsis', 'inIcu'],

  basisRelations: ['cultureBefore', 'cultureAfter', 'pairCulture', 'fio2Observation', 'ventilationAtGas', 'gcsEyeObservation',
    'gcsVerbalObservation', 'worstPlatelets', 'worstBilirubin', 'worstCreatinine', 'worstUrine', 'worstGas', 'worstMap',
    'worstVasopressor', 'worstGcs', 'baseCoagObservation', 'baseLiverObservation', 'baseCreatinineObservation',
    'baseGasObservation', 'baseGcsObservation', 'baseMapObservation', 'onsetSuspicion', 'renalAlternative',
    'renalBySepsis', 'renalAlternativeEnded'],
  decisive: ['suspicionAt', 'sofaDelta', 'sepsisStatus', 'sepsisOnsetAt'],
  windowCounts: [],
  feedFields: ['now', 'availableAt', 'observedAt', 'value', 'patient', 'setting', 'sourceRef', 'admittedAt', 'dischargedAt',
    'age', 'sex', 'icdVersion', 'code', 'startedAt', 'endedAt', 'drug', 'route', 'specimen', 'unit', 'flag', 'result', 'organism', 'resultAt'],

  clockDependent: ['now', 'sepsisRecognizedAt', 'sepsisRecognitionDelay', 'suspicionRecognizedAt', 'availableAt',
    'sepsisLabel', 'openSepsis'],
  clinicalTimes: ['suspicionAt', 'sepsisOnsetAt', 'sofaWindowStart', 'sofaWindowEnd'],

  // K3 and Sepsis-3 definitions per case
  checkCase(g, c, ctx) {
    const { P, v, o } = ctx;
    const where = `${P}:${c}`;
    const on = g.live(c, 'onsetSuspicion').pop();
    if (!on) { v('К3', 'у случая нет onsetSuspicion', where); return; }
    const a = on.value;
    if (g.cur(a, 'sepsisStatus') !== 'met') v('К3', 'onsetSuspicion — антибиотик без sepsisStatus = met', where);
    // suspicion time — time of the first element of the pair; recognized no earlier than both became available
    // the pair culture may change later with the same suspicion time (a late culture of the same moment): recognition
    // is checked against the earliest available culture from the pairCulture history (Ph9, variant delay_onset_pair)
    const cxs = g.hist(a, 'pairCulture').map(e => ms(g.cur(e.value, 'availableAt'))).filter(t => t !== undefined && !Number.isNaN(t));
    const pairKnown = Math.max(ms(g.cur(a, 'availableAt')), cxs.length ? Math.min(...cxs) : -Infinity);
    const sa = g.live(a, 'suspicionAt').pop();
    const sr = sa && ms(g.cur(sa.id, 'suspicionRecognizedAt'));
    if (sr !== undefined && sr < pairKnown) v('К3', 'подозрение распознано раньше, чем доступна пара «антибиотик — посев»', where);
    const sigma = g.live(c, 'sepsisOnsetAt').pop();
    const rec = sigma && ms(g.cur(sigma.id, 'sepsisRecognizedAt'));
    if (rec !== undefined && rec < pairKnown) v('К3', 'сепсис распознан раньше, чем доступна пара', where);
    if (rec !== undefined && sigma && rec < ms(sigma.value)) o('К3 распознан раньше клинического начала (подозрение в будущем окна)', 'да', where);
    if (g.cur(a, 'cultureBefore')) o('К3 пара закрыта', 'посевом до антибиотика', where);
    else o('К3 пара закрыта', 'посевом после антибиотика: время подозрения назначено задним числом', where);
    if (g.hist(c, 'onsetSuspicion').length > 1) o('К3 начало пересмотрено (сменилось подозрение)', 'да', where);
    o('К6 вывод держится на допущении «исходный 0»', String(g.cur(c, 'dependsOnAssumedBaseline')), where);
    if (g.cur(c, 'renalAlternative')) o('К7 случай ОПП до окна SOFA (второе объяснение почечного прироста)',
      `sepsisWithoutRenal = ${g.cur(c, 'sepsisWithoutRenal')}`, where);
    if (g.cur(c, 'renalAttribution')) o('Ф10 выбор объяснения почечного прироста',
      `${g.cur(c, 'renalAttribution')}, критерий при выбранном — ${g.cur(c, 'sepsisUnderAttribution')}`, where);
  },

  checkPatient(g, cases, ctx) {
    const { P, records, o } = ctx;
    for (const [id, info] of records) {
      if (info.model !== ABX || g.cur(id, 'suspicionAt') === undefined) continue;
      o('подозрения: sepsisStatus', String(g.cur(id, 'sepsisStatus')), `${P}:${id}`);
      for (const u of g.all(id, 'sofaUnknown')) o('подозрения: компонент не оценивается в окне', u, `${P}:${id}`);
      for (const u of g.all(id, 'baselineAssumed')) o('подозрения: исходный балл принят за 0 (нет данных до окна)', u, `${P}:${id}`);
    }
    if (cases.length > 1) o('больше одного случая сепсиса у госпитализации', String(cases.length), P);
  },
};
