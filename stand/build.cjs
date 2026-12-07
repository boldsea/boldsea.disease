#!/usr/bin/env node
// Kit for the boldsea-stand (Aa2): PoC models as they are, a stand add-on, an application with screens, and patient data.
//
//   node stand/build.cjs [--out <directory>] [--stream <MIMIC stream>] [--train <train stream>] [--check]
//
// --out    where to write the kit; default ~/boldsea-stand/applications/boldsea.disease/stage2
// --check  load the kit into the in-memory engine the same way as the stand (system applications, then files in the order of
//          load.txt), and compare the result with a step-by-step replayer run of the same patients (out/stand-check/)
//
// Models are not edited: copied from model/ with the commit mark. Everything only the stand needs goes into separate files:
//   stand-guards.bsl  ban on deleting individuals (F13 of the stand report of 19 November): deletion does not recompute
//                     dependent inferences and leaves dangling references. Revocation of values by the engine is not affected
//   aki-app.bsl       dictionary (from model declarations), lists, cards, layout, application
//   data/<patient>.bsl  data as one replay packet: all records of the patient and the clock at the end of the admission.
//                     The revision history is not reproduced in such a packet; current inferences are the same (document 21, Sec. 3.3)
//   data/P0058-before-late.bsl + live/P0058-late.bsl  live revocation of the episode end: data before the late creatinine,
//                     then one commit with it
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const R = require('../replayer/replay.cjs');

const PROJECT = path.resolve(__dirname, '..');
const ROOT = require('../replayer/boldsea-root.cjs').boldseaRoot(PROJECT);

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const OUT = path.resolve(opt('--out', path.join(os.homedir(), 'boldsea-stand/applications/boldsea.disease/stage2')));
const STREAM = opt('--stream', path.join(PROJECT, 'out/repro/data/stream-v3/stream.jsonl'));
const TRAIN = opt('--train', path.join(PROJECT, 'out/repro/gen/stream_train.jsonl'));
const CHECK = argv.includes('--check');

// load order as in the replayer (repro/run.sh): AKI application, sepsis and SA-AKI models, AKI init last
// model versions of the kit — for the README and aki-app.bsl headers; change together with the models
const VERSIONS = 'AKI v2.15, sepsis v1.5, SA-AKI v1.1';
const MODELS = ['aki-course.bsl', 'sepsis-records.bsl', 'sepsis.bsl', 'sepsis-init.bsl', 'sa-aki.bsl', 'sa-aki-init.bsl', 'aki-init.bsl'];
// demonstration (document 19): one observation for AKI and sepsis; retrospective suspicion; "not assessable" against SQL
const DEMO = ['M22987108', 'M22081550', 'M20973395'];
const LATE = { patient: 'P0058', record: 'scr-P0058-11' };   // a late creatinine from the hold window revokes the end (M9)
const TAIL_MS = 172800 * 1000;                                // clock after discharge — like the replayer's tail

const git = (args, cwd) => { try { return cp.execSync('git ' + args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return '?'; } };
const commit = git('rev-parse --short HEAD', PROJECT) + (git('status --porcelain model', PROJECT) ? ' + uncommitted changes in model/' : '');
const eb = R.engineBuild();   // commit of the sources dist was built from (document 22, T6), not HEAD of boldsea.loc
if (eb.problems.length) { console.error('engine build is stale:\n  ' + eb.problems.join('\n  ')); process.exit(1); }
const engineCommit = eb.commit;
const iso = t => new Date(t).toISOString();
const ms = s => Date.parse(s);

const files = [];   // [name, text] in load order
const write = (name, text) => { const f = path.join(OUT, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

// ---------- models ----------
const modelTexts = MODELS.map(f => [f, fs.readFileSync(path.join(PROJECT, 'model', f), 'utf8')]);
for (const [f, t] of modelTexts) files.push([f, `# Copy of model/${f} from project boldsea.disease, commit ${commit}; do not edit here — built by stand/build.cjs\n${t}`]);
const allModels = modelTexts.map(x => x[1]).join('\n');
const concepts = R.conceptsOf(allModels);

// ---------- stand add-on: ban on deleting individuals (F13) ----------
const GUARDED = new Set(['Observation', 'Intervention', 'Patient', 'AKICase', 'SepsisCase', 'Settings', 'Clock']);
{
  const lines = ['# Stand add-on (F13, stand report of 19 November): individuals of these models cannot be deleted.',
    '# Deleting an individual does not recompute dependent inferences and leaves dangling references; revocation of a value by the engine (⊥ from SetValue) is not deletion of an individual.',
    '# The lines are added to the models already loaded.', ''];
  for (const [model, concept] of Object.entries(concepts)) {
    if (!GUARDED.has(concept)) continue;
    lines.push(`${concept}: Model: ${model}`, ': Event: Delete', ':: Condition: 0', '');
  }
  files.push(['stand-guards.bsl', lines.join('\n')]);
}

// ---------- application ----------
function declared(kind) {
  const re = new RegExp(`^${kind}: Individual: (\\S+)\\s*$`, 'gm');
  return [...new Set([...allModels.matchAll(re)].map(m => m[1]))];
}
const list = (name, concept, model, cols) => [
  `View: Individual: ${name}`, ': Model: View List', `: ViewConcept: ${concept}`, ':: ViewMode: table',
  ...(model ? [`:: ViewQuery: $($Model == "${model}")`] : []),
  ...cols.map(([p]) => `:: Include: ${p}`), ...cols.flatMap(([p, t]) => [`:: ViewLabel: ${p}`, `::: Title: ${t}`]), ''];
// card of a single individual (settings): ConceptPage names the individual itself, without ViewIndividual — otherwise the stand shows
// the page twice (stand fix 4951429, branch dabstep of boldsea-stand)
const card = (name, concept, cols, individual) => [
  `View: Individual: ${name}`, ': Model: View Individual',
  `: ConceptPage: ${individual || concept}`, ':: Exclude: Delete', ...cols.flatMap(([p, t]) => [`:: ViewLabel: ${p}`, `::: Title: ${t}`]), ''];

const LISTS = [
  ['AKI Case List', 'AKICase', 'Model AKICase', 'AKI cases', [['patient', 'Patient'], ['onsetAt', 'Onset'], ['stage', 'Stage'], ['resolvedAt', 'Resolved'], ['episodeStatus', 'Status'], ['resolvedAtActUnsupported', 'Declared end unsupported']]],
  ['Sepsis Case List', 'SepsisCase', 'Model SepsisCase', 'Sepsis cases', [['patient', 'Patient'], ['sepsisOnsetAt', 'Onset'], ['sofaDelta', 'SOFA rise'], ['saAkiStatus', 'SA-AKI'], ['saAkiTiming', 'SA-AKI timing'], ['saAkiStage', 'SA-AKI stage']]],
  ['Patient List', 'Patient', 'Model Patient', 'Patients', [['admittedAt', 'Admitted'], ['dischargedAt', 'Discharged']]],
  ['Creatinine List', 'Observation', 'Model Creatinine', 'Creatinine', [['patient', 'Patient'], ['observedAt', 'Observed'], ['value', 'Creatinine, mg/dL'], ['stageScr', 'Stage by creatinine'], ['ratio', 'Ratio to baseline'], ['baselineSearch', 'Baseline found'], ['assessment', 'Assessment']]],
  ['Urine Output List', 'Observation', 'Model UrineOutput', 'Urine output', [['patient', 'Patient'], ['observedAt', 'Observed'], ['value', 'Urine, mL'], ['weightSearch', 'Weight found'], ['stageUo', 'Stage by urine output']]],
  ['Weight List', 'Observation', 'Model Weight', 'Weight', [['patient', 'Patient'], ['observedAt', 'Observed'], ['value', 'Weight, kg']]],
  ['RRT List', 'Intervention', 'Model RRT', 'RRT', [['patient', 'Patient'], ['startedAt', 'Started'], ['endedAt', 'Ended']]],
  ['Antibiotic List', 'Intervention', 'Model Antibiotic', 'Antibiotics', [['patient', 'Patient'], ['drug', 'Drug'], ['startedAt', 'Started'], ['suspicionAt', 'Suspicion'], ['sofaDelta', 'SOFA rise'], ['sepsisStatus', 'Sepsis-3']]],
  ['Culture List', 'Observation', 'Model Culture', 'Cultures', [['patient', 'Patient'], ['observedAt', 'Taken'], ['specimen', 'Specimen']]],
  ['Rule Source List', 'RuleSource', 'Model RuleSource', 'Rule sources', [['ruleRef', 'Rule'], ['guideline', 'Guideline'], ['section', 'Section'], ['ruleVersion', 'Version']]],
];
const CARDS = [
  ['Patient Card', 'Patient', [['admittedAt', 'Admitted'], ['dischargedAt', 'Discharged'], ['age', 'Age'], ['sex', 'Sex'], ['ckdSign', 'CKD code (N18/585)'], ['scrBeforeAdmission', 'Creatinine before admission'], ['baselineImputed', 'Baseline imputed (MDRD)'], ['baselinePreAdmission', 'Pre-admission baseline, mg/dL']]],
  ['AKI Case Card', 'AKICase', [['patient', 'Patient'], ['onsetAt', 'Onset'], ['stage', 'Stage'], ['stage.basis', 'Stage basis'], ['stage.stageObservedAt', 'Stage observed at'],
    ['stage.recognizedAt', 'Recognized at'], ['stage.recognitionDelay', 'Recognition delay, s'], ['caseBaseline', 'Case baseline, mg/dL'], ['lastAbnormalAt', 'Last abnormal at'],
    ['recoveryFrom', 'Recovery from'], ['resolvedAt', 'Resolved at (current)'], ['resolvedAtAct', 'Resolved at (declared)'], ['resolvedAtActUnsupported', 'Declared end unsupported'],
    ['episodeStatus', 'Status'], ['recReviewNephrotoxics', 'Review nephrotoxic drugs'], ['recRRTEvaluation', 'Evaluate RRT'], ['recMeasureWeight', 'Measure weight'], ['recRepeatScr', 'Repeat creatinine']]],
  ['Sepsis Case Card', 'SepsisCase', [['patient', 'Patient'], ['onsetSuspicion', 'Onset suspicion'], ['sepsisOnsetAt', 'Onset'], ['sepsisOnsetAt.sepsisRecognizedAt', 'Recognized at'],
    ['sofaDelta', 'SOFA rise'], ['dependsOnAssumedBaseline', 'Depends on assumed baseline 0'], ['renalAttribution', 'Renal rise attributed to'], ['sofaDeltaWithoutRenal', 'SOFA rise without renal'],
    ['saAkiCase', 'SA-AKI case'], ['saAkiStatus', 'SA-AKI'], ['saAkiTiming', 'SA-AKI timing'], ['saAkiStage', 'SA-AKI stage'], ['akiBeforeSepsis', 'AKI before sepsis']]],
  ['Antibiotic Card', 'Intervention', [['patient', 'Patient'], ['drug', 'Drug'], ['startedAt', 'Started'], ['cultureBefore', 'Culture before'], ['cultureAfter', 'Culture after'],
    ['suspicionAt', 'Suspicion'], ['inIcu', 'In ICU'], ['sofaWindowStart', 'SOFA window from'], ['sofaWindowEnd', 'SOFA window to'],
    ['sofaResp', 'Respiration'], ['sofaCoag', 'Coagulation'], ['sofaLiver', 'Liver'], ['sofaCardio', 'Cardiovascular'], ['sofaCns', 'CNS'], ['sofaRenal', 'Renal'],
    ['renalSearch', 'Renal data found'], ['sofaDelta', 'SOFA rise'], ['sofaUnknown', 'Not assessed'], ['sepsisStatus', 'Sepsis-3']]],
];
{
  const L = [`# Stand application: vocabulary, screens, layout (on top of the models: ${VERSIONS}).`,
    `# Built by stand/build.cjs from commit ${commit}. The vocabulary lists every declared model property: without it export does not output the declarations.`, '',
    'Vocabulary: Individual: AKIVocabulary', ': Model: Model_Vocabulary',
    ...declared('Attribute').map(x => `: Attributes: ${x}`), ...declared('Relation').map(x => `: Relations: ${x}`),
    ...declared('Act').map(x => `: Acts: ${x}`), ...declared('Role').map(x => `: Roles: ${x}`), ''];
  for (const [n, c, m, , cols] of LISTS) L.push(...list(n, c, m, cols));
  L.push(...card('AKI Settings Card', 'Settings', [['absRise', 'Absolute rise threshold, mg/dL'], ['ratio1', 'Stage 1 ratio'], ['ratio2', 'Stage 2 ratio'], ['ratio3', 'Stage 3 ratio'],
    ['scrAbs3', 'Stage 3 absolute creatinine, mg/dL'], ['resolutionHold', 'Resolution hold, s'], ['recalcHorizon', 'Recalculation horizon, s'], ['baselinePolicy', 'Baseline policy']], 'AKI Settings'));
  for (const [n, c, cols] of CARDS) L.push(...card(n, c, cols));
  L.push('View: Individual: Blank', ': Model: View Individual', '');
  L.push('View: Individual: AKI Menu', ': Model: View Individual');
  for (const [n, , , t] of LISTS) L.push(`: ViewLink: ${n}`, ':: LinkType: link', `:: Title: ${t}`);
  L.push(': ViewLink: AKI Settings Card', ':: LinkType: link', ':: Title: Settings', '');
  const views = ['AKI Menu', ...LISTS.map(x => x[0]), 'AKI Settings Card', ...CARDS.map(x => x[0]), 'Blank'];
  L.push('View: Individual: AKI Layout', ': Model: View Layout', ': application: AKI Course', ...views.map(v => `: ViewIndividual: ${v}`),
    ': Slot: header', ':: Format: top 40px', ':: Content: AKI Menu', ':: TargetSlot: list', ':: NoHeader: 1',
    ': Slot: list', ':: Format: left 3fr', ':: Content: AKI Case List', ...LISTS.map(x => `:: DefaultContent: ${x[0]}`), ':: DefaultContent: AKI Settings Card', ':: TargetSlot: card',
    ': Slot: card', ':: Format: right 2fr', ':: Content: Blank', ':: DefaultContent: Blank', ...CARDS.map(x => `:: DefaultContent: ${x[0]}`), ':: DefaultContent: AKI Settings Card', ':: Title: Card', '');
  L.push('Application: Individual: AKI Course', ': Model: Model_Application', ...Object.keys(concepts).map(m => `: Models: ${m}`), ': Models: Model SPA State',
    ': Vocabularies: AKIVocabulary', ': layouts: AKI Layout', ': lastLayout: AKI Layout', '',
    'SPAState: Individual: SPA State', ': Model: Model SPA State', ': currentLayout: AKI Layout', '');
  files.push(['aki-app.bsl', L.join('\n')]);
}

// ---------- data ----------
// Replay packet: patient records by availability time; a repeated record of the same individual (e.g. RRT end)
// merges with the first — immutable fields stay from the first, as in the replayer's packet(). The actor is on every line (D-201).
const actorLines = (text, actor) => text.split('\n').map(l => l ? `${l} ~ ${actor}` : l).join('\n');
function dataPacket(recs, until) {
  const items = recs.map((r, i) => ({ r, i, t: R.availability(r, false) }));
  const first = Math.min(...items.map(x => x.t));
  for (const x of items) if (x.r.model === 'Model Patient') x.t = Math.min(x.t, first);
  const kept = items.filter(x => until === undefined || x.t <= until)
    .sort((a, b) => a.t - b.t || (a.r.model === 'Model Patient' ? -1 : 0) - (b.r.model === 'Model Patient' ? -1 : 0) || a.i - b.i);
  const merged = new Map();
  for (const { r } of kept) {
    const label = r.model === 'Model Patient' ? r.patient : r.id;
    if (!merged.has(label)) { merged.set(label, { ...r }); continue; }
    const m = merged.get(label);
    for (const [k, v] of Object.entries(r)) if (!['patient', 'observedAt', 'availableAt', 'admittedAt', 'startedAt', 'value', 'id', 'model'].includes(k)) m[k] = v;
  }
  const blocks = [...merged.values()].map(r => actorLines(R.packet(r, concepts[r.model], new Set(), false).text, 'feed'));
  const pat = recs.find(r => r.model === 'Model Patient');
  const lastT = Math.max(...kept.map(x => x.t));
  const clock = until !== undefined ? until : Math.max(pat && pat.dischargedAt ? ms(pat.dischargedAt) : lastT, lastT) + TAIL_MS;
  blocks.push(actorLines(`Clock: Individual: Sim Clock\n: Model: Model Clock\n: now: ${iso(clock)}`, 'clock'));
  return { text: blocks.join('\n\n') + '\n', records: merged.size, clock };
}
const byM = new Map(), byT = new Map();
for (const r of R.readStream(STREAM)) if (DEMO.includes(r.patient)) { if (!byM.has(r.patient)) byM.set(r.patient, []); byM.get(r.patient).push(r); }
for (const r of R.readStream(TRAIN)) if (r.patient === LATE.patient) { if (!byT.has(r.patient)) byT.set(r.patient, []); byT.get(r.patient).push(r); }
const dataFiles = [];
for (const pid of DEMO) {
  const d = dataPacket(byM.get(pid));
  dataFiles.push([`data/${pid}.bsl`, `# Data ${pid} (MIMIC-IV demo, adapter v3): ${d.records} records in one replay batch, clock — ${iso(d.clock)}\n${d.text}`, pid]);
}
{
  const recs = byT.get(LATE.patient);
  const late = recs.find(r => r.id === LATE.record);
  const tLate = R.availability(late, false);
  const before = dataPacket(recs.filter(r => r.id !== LATE.record), tLate - 60000);
  dataFiles.push([`data/${LATE.patient}-before-late.bsl`, `# Data ${LATE.patient} (train, synthetic data) before the late creatinine ${LATE.record}: ${before.records} records, clock — ${iso(before.clock)}.\n# By this point the episode end is confirmed; then live/${LATE.patient}-late.bsl via commit\n${before.text}`, LATE.patient]);
  const liveText = [actorLines(`Clock: Individual: Sim Clock\n: Model: Model Clock\n: now: ${iso(tLate)}`, 'clock'),
    actorLines(R.packet(late, concepts[late.model], new Set(), false).text, 'feed')].join('\n\n') + '\n';
  write(`live/${LATE.patient}-late.bsl`, `# Commit (authoring) after data/${LATE.patient}-before-late.bsl: a late creatinine from the hold window.\n# Expected: resolvedAt revoked, resolvedAtAct stays, resolvedAtActUnsupported = 1, episodeStatus = open\n${liveText}`);
}

// ---------- writing ----------
for (const [f, t] of files) write(f, t);
for (const [f, t] of dataFiles) write(f, t);
write('load.txt', [`# Load order on the stand (ResetAgent, then load each file); built from commit ${commit}, engine ${engineCommit}`,
  ...files.map(x => x[0]), '# data — one file per graph (the Sim Clock is shared and only moves forward; MIMIC patient dates are shifted to different years):', ...dataFiles.map(x => x[0]), '# then, for P0058, commit the contents of live/P0058-late.bsl', ''].join('\n'));
write('README.md', `# AKI Course: stage 2 on the stand

Built by \`stand/build.cjs\` of project \`boldsea.disease\` (\`~/local/boldsea.disease\`, commit \`${commit}\`). Engine: \`dist\` built from the sources
of commit \`${engineCommit}\` (HEAD of \`~/local/boldsea.loc\` — \`${eb.head}\`). Models are copies of the project's \`model/\`; everything else is generated; do not edit here. Rebuild:
\`node stand/build.cjs --check\` in the project. A rebuild overwrites this README; \`expected.md\` is written by hand and is not overwritten.

**Expected values, counts after loading and the refusal scenario — [expected.md](expected.md).** Documents the kit refers to
are in the project: \`~/local/boldsea.disease/docs/19-demonstration.md\` and \`~/local/boldsea.disease/docs/21-engine-decisions.md\`.

Models: ${VERSIONS}. The previous version on the stand (AKI v2.1 with F12, F13) is one level up and untouched.

## Loading

\`ResetAgent\`, then \`load\` the files in the order of \`load.txt\`: seven model files, \`stand-guards.bsl\`, \`aki-app.bsl\`, one file from \`data/\`.
After loading, count by the table in Sec. 1 of \`expected.md\`.
One patient per graph: the clock is shared and only moves forward, and MIMIC patient dates are shifted to different years.

| File | Contents |
| --- | --- |
| \`stand-guards.bsl\` | F13: individuals of records, cases, the patient, settings and the clock cannot be deleted. Revocation of a value by the engine is not deletion of an individual and still works |
| \`aki-app.bsl\` | Vocabulary (all declared properties); lists: AKI and sepsis cases, patients, creatinine, urine output, weight, RRT, antibiotics, cultures, rule sources; cards: patient, AKI case, sepsis case, antibiotic (SOFA), settings |
| \`data/<patient>.bsl\` | All records of the patient in one replay batch (actor \`feed\` on every line, D-201) and the clock at the end of the admission + 48 h |

F12 of the previous version (case birth only from evidence) is no longer needed: a case is born only by a batch from the \`registry\` actor, and the case models have \`Permission: caseRegistry\` (document 21, item 3.4).

## What to show

| Patient | What is visible |
| --- | --- |
| M22987108 | One creatinine serves both the AKI case and the renal SOFA of sepsis (document 19) |
| M22081550 | Suspected infection is assigned retroactively by the second element of the antibiotic–culture pair |
| M20973395 | Respiration not assessed: the model says "not assessable", not "no" |
| P0058 | Live revocation of the episode end: \`data/P0058-before-late.bsl\` — the end is confirmed; then \`commit\` the contents of \`live/P0058-late.bsl\` — a late creatinine from the hold window. Each line of the batch names its actor (\`~ clock\`, \`~ feed\`), and permissions are checked for that actor (D-201), so the current stand actor can be anyone; run \`dryRun\` first. \`resolvedAt\` is revoked, \`resolvedAtAct\` stays, \`resolvedAtActUnsupported\` = 1, the status is open again; the flag's \`Cause\` holds the clearing event of the end, and the clearing's \`Cause\` holds the late creatinine |

## How this differs from a replayer run

A replay batch puts all records in at once, so there is no revision history, and acts take their time from the final clock: \`recognizedAt\`,
\`suspicionRecognizedAt\` and the recognition delays are the load moment, not the moment the data arrived. Birth labels \`caseLabel\` /
\`sepsisLabel\` sit on every positive record, yet only one case is born. Current inferences — stages, case onsets and ends,
SOFA, sepsis, SA-AKI, recommendations — match the stepwise run (checked with \`--check\` on three MIMIC patients; before AKI v2.13
the recommendations of a resolved case differed — \`Condition\` [O2] froze them, document 21, Sec. 4).
`);
console.log(`комплект → ${OUT}: ${files.length} файлов приложения, ${dataFiles.length} файлов данных`);

// ---------- in-memory check ----------
if (CHECK) {
  const { EventFlowStorage } = require(ROOT + '/packages/eventflow-core/dist/engine/storage');
  const { loadGenesisMetaFromText } = require(ROOT + '/packages/eventflow-bsl/dist');
  const meta = loadGenesisMetaFromText(fs.readFileSync(ROOT + '/packages/eventflow-core/genesis/genesis-kernel.md', 'utf8'));
  const bundle = JSON.parse(fs.readFileSync(ROOT + '/packages/eventflow-core/dist/engine/applications-bundle.json', 'utf8'));
  const chk = path.join(PROJECT, 'out/stand-check');
  fs.mkdirSync(chk, { recursive: true });
  const quietly = f => { const q = console.log; console.log = () => {}; try { return f(); } finally { console.log = q; } };
  const run = (name, dataText, liveText) => {
    const t0 = Date.now();
    const s = new EventFlowStorage('stand-' + name);
    s.setGenesisMeta(meta);
    const commits = [];
    const apply = (label, text, mode) => {
      const before = s.listEvents().length;
      const r = quietly(() => s.commitSemanticBslFlowV1Packet(text, { genesisMeta: meta, mode, modeSource: 'explicit' }));
      commits.push({ index: commits.length, label, ok: !!r.ok, from: before });
      if (!r.ok) throw new Error(`${name}: ${label} rejected: ${(r.message || JSON.stringify(r.errors || r)).slice(0, 1500)}`);
    };
    for (const a of bundle.applications) apply('app', a.bsl, 'replay');
    for (const [f, t] of files) apply(f === 'aki-init.bsl' || f.endsWith('-init.bsl') ? 'init' : 'app', t, 'replay');
    apply('data', dataText, 'replay');
    if (liveText) apply('live', liveText, 'authoring');
    const lbl = x => { const e = s.maybeById(x); return e ? (e.value ?? x) : x; };
    const evs = s.listEvents();
    const owner = i => { let c = null; for (const k of commits) if (i >= k.from) c = k.index; return c; };
    const events = evs.map((e, i) => ({ id: e.id, base: e.base, type: e.type, value: e.value, actor: lbl(e.actor), model: lbl(e.model),
      cause: e.cause || [], deleted: s.isDeleted(e.id), commit: owner(i), deletedAt: null }));
    const res = { meta: { patient: name, wallMs: Date.now() - t0, events: events.length }, summary: {}, commits, rejections: [], futureViolations: [], events };
    fs.writeFileSync(path.join(chk, name + '.json'), JSON.stringify(res));
    return { s, events, ms: Date.now() - t0 };
  };
  const live = fs.readFileSync(path.join(OUT, `live/${LATE.patient}-late.bsl`), 'utf8');
  for (const [f, t, pid] of dataFiles) {
    const name = path.basename(f, '.bsl');
    const r = run(name, t, f.includes('before-late') ? live : null);
    const val = (base, type) => { const e = r.events.filter(x => x.base === base && x.type === type && !x.deleted).pop(); return e ? e.value : '—'; };
    const cases = r.events.filter(e => e.type === 'Individual' && /^(AKI \S+ N\d+|SEPSIS \S+)$/.test(String(e.value)) && !e.deleted).map(e => e.value);
    console.log(`${name}: ${r.events.length} событий, ${(r.ms / 1000).toFixed(1)} с; случаи: ${cases.map(c => {
      const id = r.events.find(e => e.value === c && e.type === 'Individual').id;
      return c.startsWith('AKI') ? `${c} стадия ${val(id, 'stage')}, конец ${val(id, 'resolvedAt')}, акт ${val(id, 'resolvedAtAct')}, без опоры ${val(id, 'resolvedAtActUnsupported')}, ${val(id, 'episodeStatus')}`
        : `${c} начало ${val(id, 'sepsisOnsetAt')}, SA-AKI ${val(id, 'saAkiStatus')}`;
    }).join('; ') || 'нет'}`);
  }
}
