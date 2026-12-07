#!/usr/bin/env node
// Load stream for measuring speed (plan, step 1): N days of hourly urine output, creatinine every 12 h,
// one weighing, an episode of oliguria and rising creatinine in the middle. Not the PoC synthetic data.
//   node replayer/sample/make-load.cjs [days=14] [patients=1] > file
'use strict';
const days = +(process.argv[2] || 14), n = +(process.argv[3] || 1);
const H = 3600e3, T0 = Date.parse('2150-03-01T00:00:00.000Z'), iso = t => new Date(t).toISOString();
const out = [];
for (let p = 1; p <= n; p++) {
  const P = `L${p}`, hours = days * 24, mid = Math.floor(hours / 3);
  out.push({ patient: P, model: 'Model Patient', admittedAt: iso(T0), dischargedAt: iso(T0 + hours * H) });
  out.push({ patient: P, model: 'Model Weight', id: `w-${P}-1`, observedAt: iso(T0), availableAt: iso(T0), sourceRef: `load:${P}:w:1`, value: 70 });
  for (let h = 1; h <= hours; h++) {
    const olig = h > mid && h < mid + 30;
    out.push({ patient: P, model: 'Model UrineOutput', id: `uo-${P}-${h}`, observedAt: iso(T0 + h * H), availableAt: iso(T0 + h * H), sourceRef: `load:${P}:uo:${h}`, value: olig ? 20 : 60 });
    if (h % 12 === 0) {
      const v = h < mid ? 1.0 : h < mid + 48 ? 1.0 + 0.02 * (h - mid) : Math.max(1.0, 1.96 - 0.01 * (h - mid - 48));
      out.push({ patient: P, model: 'Model Creatinine', id: `scr-${P}-${h / 12}`, observedAt: iso(T0 + h * H), availableAt: iso(T0 + (h + 2) * H), setting: 'inpatient', sourceRef: `load:${P}:scr:${h / 12}`, value: +v.toFixed(2) });
    }
  }
}
process.stdout.write(out.map(r => JSON.stringify(r)).join('\n') + '\n');
