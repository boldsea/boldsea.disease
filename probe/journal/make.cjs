#!/usr/bin/env node
// Probe of model workarounds for journal Z4 (document 16, R5): what it costs to close classes 1 and 2 by a model edit,
// without changing the engine. Models are not edited: edits are applied to copies.
//
//   node probe/journal/make.cjs <directory for copies>
//
// Class 1 (grounds in Condition). The stage / status check moves from Condition into the value expression:
//   Condition: <stage ≥ 1> && <no case>   →   Condition: <no case>;  SetValue: <stage ≥ 1> ? <label> : undefined
//   Reads in SetValue go into Cause. The "no case" check stays in Condition: it is grounds from absence (class 2).
// Class 2 (inference from absence). A read of the record's own time is added to the expression:
//   SetValue: X   →   SetValue: IsDefined($$.observedAt) ? X : undefined
//   A record always has observedAt, the value is the same; the feed record (the observation searched on) appears in Cause.
// Writes aki-course.bsl and sepsis.bsl with the edits and patches.json — what and how many lines were changed.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const out = process.argv[2];
if (!out) { console.error('directory for copies required'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

const patches = [];
function patch(text, file, cls, what, from, to, count) {
  const n = text.split(from).length - 1;
  if (n !== count) throw new Error(`${file}: «${what}» — found ${n}, expected ${count}`);
  patches.push({ file, class: cls, what, places: n });
  return text.split(from).join(to);
}

// ---------- AKI ----------
let aki = fs.readFileSync(path.join(ROOT, 'model/aki-course.bsl'), 'utf8');
const NO_CASE = 'Count($($Base == "AKICase", patient == $.patient, IsUndefined($$It.resolvedAt) == true)) == 0 && Count($($Base == "AKICase", patient == $.patient, resolvedAt >= $.observedAt)) == 0';
const LABEL = 'Concat("AKI ", @.patient.$Value, " N", ToString(Count($($Base == "AKICase", patient == $.patient)) + 1))';
for (const s of ['stageScr', 'stageUo']) {
  aki = patch(aki, 'aki-course.bsl', 1, `caseLabel ← ${s}: проверка стадии из Condition в SetValue`,
    `:: Condition: $$.${s} >= 1 && $$.observedAt > @@.patient.admittedAt && ${NO_CASE}\n:: SetValue: ${LABEL}`,
    `:: Condition: ${NO_CASE}\n:: SetValue: $$.${s} >= 1 && $$.observedAt > @@.patient.admittedAt ? ${LABEL} : undefined`, 1);
}
aki = patch(aki, 'aki-course.bsl', 2, 'Model Creatinine: assessment — чтение observedAt',
  ':: SetValue: (IsDefined($$.ratio) && IsDefined($$.absRiseMet)) ? "complete"',
  ':: SetValue: IsUndefined($$.observedAt) ? undefined : (IsDefined($$.ratio) && IsDefined($$.absRiseMet)) ? "complete"', 1);
aki = patch(aki, 'aki-course.bsl', 2, 'Model Creatinine: missing — чтение observedAt',
  ':: SetValue: Map(["baseline", "prior48h"]',
  ':: SetValue: IsUndefined($$.observedAt) ? undefined : Map(["baseline", "prior48h"]', 1);

// ---------- sepsis ----------
let sep = fs.readFileSync(path.join(ROOT, 'model/sepsis.bsl'), 'utf8');
sep = patch(sep, 'sepsis.bsl', 1, 'sepsisLabel ← sepsisStatus: проверка статуса из Condition в SetValue',
  ':: Condition: $$.sepsisStatus == "met" && Count($($Base == "SepsisCase", patient == $.patient)) == 0\n:: SetValue: Concat("SEPSIS ", @.patient.$Value)',
  ':: Condition: Count($($Base == "SepsisCase", patient == $.patient)) == 0\n:: SetValue: $$.sepsisStatus == "met" ? Concat("SEPSIS ", @.patient.$Value) : undefined', 1);
sep = patch(sep, 'sepsis.bsl', 2, 'Model PaO2: ventilated — чтение observedAt',
  ':: SetValue: IsDefined($$.ventilationAtGas)',
  ':: SetValue: IsUndefined($$.observedAt) ? undefined : IsDefined($$.ventilationAtGas)', 1);

fs.writeFileSync(path.join(out, 'aki-course.bsl'), aki);
fs.writeFileSync(path.join(out, 'sepsis.bsl'), sep);
fs.writeFileSync(path.join(out, 'patches.json'), JSON.stringify(patches, null, 1));
for (const p of patches) console.log(`класс ${p.class}  ${p.file}: ${p.what} (${p.places})`);
console.log(`→ ${out}`);
