#!/usr/bin/env node
// Test canonical stream for checking the replayer (not the PoC synthetic data: that is built by the Python generator).
// Five patients following the step 0 probe scenarios:
//   S-RISE  rise, stages 1 → 2, recovery (probe/run.cjs)
//   S-LATE  a late-available result shifts the onset (probe/late.cjs)
//   S-OLIG  oliguria with hourly urine output and weight, a nephrotoxic drug, RRT with a later end
//   S-CKD   CKD: outpatient creatinine 1.9 30 days before the current 2.0 (step0, patient B)
//   S-NOHX  no history: creatinine 2.0 (step0, patient C)
'use strict';
const fs = require('fs');
const path = require('path');
const H = 3600e3, D = 24 * H;
const iso = t => new Date(t).toISOString();
const out = [];
const T0 = Date.parse('2150-03-01T00:00:00.000Z');

function patient(p, admit, disch, extra = {}) { out.push({ patient: p, model: 'Model Patient', admittedAt: iso(admit), dischargedAt: iso(disch), ...extra }); }
function scr(p, n, t, v, delayH, setting = 'inpatient') {
  out.push({ patient: p, model: 'Model Creatinine', id: `scr-${p}-${n}`, observedAt: iso(t), availableAt: iso(t + delayH * H), setting, sourceRef: `sample:${p}:scr:${n}`, value: v });
}

// S-RISE
patient('S-RISE', T0, T0 + 8 * D);
[[0, 1.0, 2], [24, 1.1, 2], [48, 1.6, 2], [60, 2.3, 3], [84, 1.6, 2], [108, 1.2, 2], [132, 1.1, 2], [156, 1.05, 2]]
  .forEach(([h, v, d], i) => scr('S-RISE', i + 1, T0 + h * H, v, d));

// S-LATE
patient('S-LATE', T0, T0 + 5 * D);
[[0, 1.0, 2], [24, 1.0, 2], [40, 1.5, 30], [48, 1.4, 2], [60, 2.1, 2]]
  .forEach(([h, v, d], i) => scr('S-LATE', i + 1, T0 + h * H, v, d));

// S-OLIG
patient('S-OLIG', T0, T0 + 5 * D);
out.push({ patient: 'S-OLIG', model: 'Model Weight', id: 'w-S-OLIG-1', observedAt: iso(T0), availableAt: iso(T0), sourceRef: 'sample:S-OLIG:w:1', value: 70 });
out.push({ patient: 'S-OLIG', model: 'Model Nephrotoxic', id: 'ntx-S-OLIG-1', availableAt: iso(T0 + 10 * H), drug: 'vancomycin', startedAt: iso(T0 + 10 * H), sourceRef: 'sample:S-OLIG:ntx:1' });
for (let h = 1; h <= 96; h++) {
  const v = h > 40 && h < 70 ? 20 : 60;
  out.push({ patient: 'S-OLIG', model: 'Model UrineOutput', id: `uo-S-OLIG-${h}`, observedAt: iso(T0 + h * H), availableAt: iso(T0 + h * H), sourceRef: `sample:S-OLIG:uo:${h}`, value: v });
  if (h % 12 === 0) scr('S-OLIG', h / 12, T0 + h * H, h < 36 ? 1.0 : h < 80 ? +(1.0 + 0.02 * (h - 36)).toFixed(2) : 1.5, 2);
}
out.push({ patient: 'S-OLIG', model: 'Model RRT', id: 'rrt-S-OLIG-1', availableAt: iso(T0 + 70 * H), startedAt: iso(T0 + 70 * H), sourceRef: 'sample:S-OLIG:rrt:1' });
out.push({ patient: 'S-OLIG', model: 'Model RRT', id: 'rrt-S-OLIG-1', availableAt: iso(T0 + 90 * H), endedAt: iso(T0 + 90 * H), sourceRef: 'sample:S-OLIG:rrt:1' }); // update: end

// S-CKD
const T1 = Date.parse('2150-03-10T00:00:00.000Z');
patient('S-CKD', T1 - 6 * D, T1 + 2 * D);
scr('S-CKD', 1, T1 - 30 * D, 1.9, 2, 'outpatient');
scr('S-CKD', 2, T1, 2.0, 2);

// S-NOHX
patient('S-NOHX', T1 - 6 * D, T1 + 2 * D);
scr('S-NOHX', 1, T1, 2.0, 2);

const file = path.join(__dirname, 'stream.jsonl');
fs.writeFileSync(file, out.map(r => JSON.stringify(r)).join('\n') + '\n');
console.log(`${out.length} записей → ${file}`);
