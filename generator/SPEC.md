# Synthetic admission generator — specification

*Translated from the Russian original, which is not published in this repository.*

Refines Sec. 2.1 of document 03. Revision 2 — after the expert review of 10 trajectories (see Sec. 13). **This document is on the generator side.** The model-building side does not read it (knowledge firewall): it contains the kinetic constants, distributions, class shares, noise and delay parameters.

Principle: the generator models physiology, not KDIGO. Stages are never computed and KDIGO thresholds are never used. A scenario is defined by the trajectory of the hidden GFR fraction `g(t)` and (for S10) the hidden urine concentrating factor `h(t)`; everything observable is derived from them.

## 1. Patient

| Quantity | Distribution | Where |
| --- | --- | --- |
| Sex | 50 % f | truth |
| Age | N(62, 16), clipped to 18–90 | truth |
| Race (black) | 12 % | truth |
| Weight `W`, kg | m N(82, 15), f N(70, 14), clipped to 40–160 | truth; observation — see Sec. 6 |
| `S_base`, mg/dL — creatinine at `g = 1` | lognormal, median m 0.95 / f 0.75, σ_log 0.15 | truth |
| `g0` — baseline GFR fraction | without CKD U(0.90; 1.05); CKD U(0.25; 0.60) | truth |

CKD: all S5 and 10 % of patients of classes S2, S3, S6, S8 (AKI on CKD). There are no patients on chronic dialysis.

The patient record carries `age` (years, 0.1) and `sex` (`F`/`M`). The imputed baseline (MDRD at eGFR 75) is computed by the model, not written to the stream (AKI v2.15; before that the generator wrote `baselineImputed` with a race coefficient). Race is in the truth only.

## 2. Hidden trajectory

`g(t) = g0 · m(t) · b(t)`, where

- `b(t)` — biological variability: `exp(x)`, `x` is an Ornstein–Uhlenbeck process, σ 0.025, τ 48 h;
- `m(t)` — the injury profile, a product of episodes. An episode: 1 before `onset`; a linear fall to `m_min` over `T_drop`; a plateau `T_plat`; recovery `m(t) = m_rec − (m_rec − m_min)·exp(−(t − t_plat_end)/τ_rec)`.

Episode truth: `onset`, `nadirAt = onset + T_drop`, `plateauEnd`, `recoveredAt = plateauEnd + τ_rec · ln 10` (90 % of the way to `m_rec` covered), `mMin`, `mRec`, `kind` (`gfr` | `urine`).

**Creatinine kinetics** (one-compartment, Waikar & Bonventre 2009):

`dS/dt = (k / v(t)) · (γ(t) · S_base − (g(t) + c_rrt(t)) · S)`

- Patient `k` = normal GFR / volume of distribution: GFR_norm = (110 − 1.0·max(0, age − 35)) · (W/75)^0.5 mL/min, volume = TBW (m 0.6·W, f 0.5·W). Median `k` ≈ 0.12 h⁻¹ (t½ ≈ 6 h; the plan had "≈ ln 2 / 4 h" for a normal GFR of 120; refined after the expert's remark on the rate of rise).
- `γ(t)` — relative creatinine generation. Outside hospital 1; in hospital U(0.85; 0.97), in the ICU U(0.70; 0.85); first-order transition: decrease τ 12 h, recovery τ 120 h. In addition `× (1 − 0.2·(1 − m(t)))` — generation is reduced in proportion to injury depth (acute illness). Result: at zero GFR the rise is ≈ 1–1.6 mg/dL/day, rarely up to ≈ 2.
- `v(t)` — relative volume of distribution: 1; in the ICU U(1.05; 1.25) (fluid loading), rise τ 12 h, return τ 120 h.
- `c_rrt` — RRT clearance as a fraction of normal GFR: during a session U(0.20; 0.30), between sessions 0.

Integration is exact on a piecewise-constant 6-min grid: `S ← S_ss + (S − S_ss)·exp(−k·g_eff·Δt / v)`, `S_ss = γ·S_base / g_eff`, `g_eff = g + c_rrt`. The initial value is the steady state, `t0` = min(admission, start of the first episode) − 7 days.

## 3. Scenario classes

Shares per the table in Sec. 2.1: S1 100, S2 60, S3 60, S4 40, S5 60, S6 40, S7 30, S8 30, S9 40, S10 40 (500 in total). Time is counted from admission `A` (h).

| Class | Trajectory |
| --- | --- |
| S1 | No episodes. ICU 25 % |
| S2 | 1 episode: `onset` A+U(12,72), `m_min` U(0.50; 0.70), `T_drop` U(4,12), `T_plat` U(12,48), `τ_rec` U(12,36), `m_rec` U(0.92; 1.0). ICU 35 % |
| S3 | 1 episode: `onset` A+U(6,72), `m_min` U(0.15; 0.45), `T_drop` U(6,24), `T_plat` U(24,96), `τ_rec` U(24,72), `m_rec` U(0.7; 1.0). ICU 60 % |
| S4 | 1 episode before admission: `onset` A−U(8,48), `m_min` U(0.2; 0.5), `T_drop` U(4,12), `T_plat` U(6,36), `τ_rec` U(24,60), `m_rec` U(0.8; 1.0). No outpatient history. ICU 40 % |
| S5 | CKD, no episodes; outpatient history in 50 %. ICU 20 % |
| S6 | 2 episodes: first `onset` A+U(6,48), `m_min` U(0.35; 0.7), `T_drop` U(4,12), `T_plat` U(6,24), `τ_rec` U(12,30), `m_rec` U(0.92; 1.0); second — U(48,120) after the `recoveredAt` of the first, `m_min` U(0.25; 0.6), the rest as for the first. ICU 50 % |
| S7 | 1 severe episode: `onset` A+U(6,48), `m_min` U(0.03; 0.12), `T_drop` U(6,24), `T_plat` U(72,240), `τ_rec` U(48,120), `m_rec` U(0.4; 0.9). RRT (CRRT): start `nadirAt` + U(24,72), end `plateauEnd` + U(12,72); sessions of U(18,72) h with breaks of U(1,6) h (10 % — U(6,16) h): circuit change, filter clotting. ICU 100 % |
| S8 | 1 episode: `onset` A+U(12,72), `m_min` U(0.3; 0.65), `T_drop` U(4,12), `T_plat` U(12,48), `τ_rec` U(24,48), `m_rec` U(0.85; 1.0). A forced late result: the first inpatient collection in the interval [`onset` + `T_drop`/2, `plateauEnd`] gets a delay of max(U(8,24) h; availability of the next collection − collection + U(1,4) h) — the result arrives after the next one. ICU 50 % |
| S9 | 1 small episode: the rise amplitude of the latent steady-state creatinine `ΔS` U(0.20; 0.40) mg/dL, from which `m_min` is the solution of `γ·S_base/g0 · ((1 − 0.2·(1 − m))/m − 1) = ΔS` (`γ` is the inpatient generation: ICU or ward); `onset` A+U(12,72), `T_drop` U(4,12), `T_plat` U(12,36), `τ_rec` U(12,36), `m_rec` U(0.95; 1.0). Creatinine noise CV in the upper half of the range. ICU 35 % |
| S10 | GFR without an episode (`g` only with a weak dip `m_min` U(0.88; 0.97), `T_plat` ≤ 12 h). An episode of `kind = urine`: `h(t)` falls to U(0.10; 0.40) over U(1,4) h, plateau U(6,30) h, recovery τ U(4,12) h to 1. Always in the ICU, the dip entirely inside the ICU. Weight known in 50 % |

**Precipitating factor** (S2, S3, S6, S7, S8; probability 0.55): a nephrotoxic drug is started at A+U(0,24) h, and the `onset` of the first episode = drug start + the drug's manifestation delay (aminoglycosides U(96,168) h; vancomycin, amphotericin B U(72,168); tacrolimus U(48,168); contrast, NSAIDs, acyclovir U(24,72)). It replaces the random `onset` of the class.

**ICU.** Directly at admission: start A+U(0,6) h. For an in-hospital episode, with probability 0.5 — transfer on deterioration: start max(A+U(0,6); `onset` − U(−6,12)) (S10 — `onset` − U(2,24)). Duration U(48,144) h; for classes with an episode the ICU stay is extended to `nadirAt`+48 h (S7 — to the end of RRT + 24 h; S10 — to the recovery of `h` + 24 h), but it ends no later than 24 h before discharge.

**Discharge.** Without episodes: A + U(72, 240) h. With episodes: max(last `recoveredAt` (the `h` episode for S10) + U(24,96); A + 72); S7 — no earlier than the end of RRT + U(48,120). Upper limit 28 days (late events are cut at discharge). Discharge is in the daytime: if the computed moment is outside 10:00–18:00, it is moved to the nearest 10:00–18:00 (the same day if before 10:00, otherwise the next day), U within the window; to the whole minute.

## 4. Creatinine observation

- Value `= S(t)·(1 + ε)`, `ε ~ N(0, CV)`, clipped at ±2.5·CV, patient CV U(0.02; 0.03) (S9: U(0.025; 0.03)); together with biological variability the spread is ≈ 5–7 % of the value. With probability 0.005 — a single artifact outlier ±U(12; 25) %. Rounded to 0.01 mg/dL.
- Collection rhythm: at admission — A + U(0; 2) h; then a morning draw every day at U(04:00; 07:00); in the ICU additionally 1–3 draws per day at U(10:00; 23:30) (only within the ICU stay). Draws closer than 2 h to the previous one are discarded; the last one is no later than discharge. Time to the whole minute.
- Outpatient history: S4 — none; S5 — 50 % with history; others — 0 values with probability 0.4, otherwise 1–4. Time U(7; 365) days before admission, at U(07:30; 13:00); latent `g` for the history is `g0·b`, for CKD with a slow drift: `g_hist = g0·(1 + 0.05·years_before_admission)`. `setting = outpatient`, delay U(2; 48) h.

## 5. Availability

`availableAt − observedAt` for inpatient creatinine: with probability 0.03 — U(6; 24) h; otherwise for the morning draw — availability at U(07:00; 09:00) of the same day (no less than 0.5 h after collection), for others — lognormal (median 1.5 h, σ_log 0.45, no less than 0.25 h). S8 — in addition one forced late result (Sec. 3). Availability time is rounded to the minute.

Urine output and weight: `availableAt := observedAt`. RRT: the start is available after U(0; 1) h, the end after U(0; 2) h. Nephrotoxics: `availableAt = startedAt` / `endedAt`. Each RRT session is a separate `RRT` record with its own `id`.

## 6. Urine output and weight

- Hourly urine output only in the ICU (catheter). Records are by whole hours, the first is the first whole hour after ICU start + 1 h; `observedAt` is the end of the hour.
- Rate `u(t) = u0 · W · (g(t)/g0) · h(t)`, `u0` lognormal, median 1.1 mL/kg/h, σ_log 0.2. The hourly volume is the integral of the rate `r`; with probability 0.7·exp(−r/8) — zero; otherwise × lognormal noise with σ = 0.25 + 0.6·exp(−r/20) (irregular at small volumes). With probability 0.05 part of a non-zero volume (30–70 %) is carried over to the next hour (bag emptying). Rounding: to 1 mL below 20 mL, otherwise to 5 mL.
- Gaps: about 10 % of hours — single ones (probability 0.07, at `r` < 10 mL/h — 0.14) and blocks of 2–4 h (block start 0.01). A missing hour has no record.
- Weight is known in 85 % (S10 — 50 %): a record at A + U(0; 6) h, value `W` + N(0; 1.5), rounded to 0.1 kg; in 30 % of them a second record after U(48; 120) h (if before discharge), `W` + N(0; 2).

## 7. Interventions

- Nephrotoxics. List: vancomycin, gentamicin, amikacin, ibuprofen, ketorolac, iodinated contrast, amphotericin B, acyclovir, tacrolimus. The precipitating drug (Sec. 3) is stopped at `onset` + U(24; 72) h; contrast is a single dose (end after 0.5 h). In patients with a precipitating drug, with probability 0.3 — one more, unrelated. In S1, S5, S9 — 0.15; S4 — 0.25; S10 — 0.20: one unrelated drug, start A + U(0; 72) h, duration U(24; 168) h (contrast 0.5 h). In total ≈ 30–35 % of patients. The end is cut at discharge.
- RRT — only S7 (Sec. 3). Each session is an `RRT` record (`rrt-<P>-<n>`): the start and a separate update record with `endedAt`.

## 8. Output format

JSONL, one record per line. Time `YYYY-MM-DDTHH:MM:SS.sssZ`, UTC. Admission dates are random in 2150–2189. Fields in order: `patient, model, id, admittedAt, dischargedAt, age, sex, observedAt, availableAt, setting, sourceRef, drug, startedAt, endedAt, value`. `sourceRef = gen:<P>:<kind>:<n>`, kind: `scr`, `uo`, `wt`, `rrt`, `ntx`. `id = <kind>-<P>-<n>`. `setting` — creatinine only. Stream lines within a file are sorted by patient, then by `availableAt` (the `Model Patient` record first).

## 9. Split

Stratified by class in the ratio 2:1:2 — train 200, tune 100, test 200. Identifiers `P0001…P0500` are assigned by a random permutation: the class and set cannot be guessed from the number. One admission per patient.

## 10. Counterfactuals

30 test-set patients (preferably S2, S3, S4, S5, S6, S8, S9), each with 1–2 variants (`<P>~cf1`, `<P>~cf2`) of different kinds:

- `drop_early` — the earliest inpatient creatinine is removed;
- `shift_early` — the earliest inpatient collection is shifted later by U(6; 24) h; the value is recomputed from the latent `S` at the new moment with the same `ε`, availability with the same delay;
- `add_history` — for a patient without outpatient history, 1–3 outpatient values are added (as in Sec. 4).

A variant is the full stream of the patient with a new id; the `id` and `sourceRef` of records are rewritten for the new id, the numbers of unchanged records are kept. `counterfactual_variants.json` lists the changes (what was removed / shifted / added) without the truth.

## 11. Truth

`truth/patients.jsonl` — per patient: class, set, sex, age, race, `W`, whether weight is known, `S_base`, `g0`, CKD, ICU and its kind (direct / transfer), episodes (Sec. 2), RRT sessions, precipitating drug, nephrotoxics, forced late record (S8), CV, `u0`, `k`, `γ` and `v` (ward, ICU). `truth/latent_hourly.csv` — hourly from min(A, first `onset`) − 24 h to discharge: `g`, `h`, latent `S`, `c_rrt`, `gen` (`γ`), `vol` (`v`). `truth/review_map.json` — the class of the 10 review patients. The stream contains nothing from the truth.

## 12. Seed

Everything is deterministic given `--seed`: `numpy.random.SeedSequence(seed)` spawns independent streams for class assignment, each patient and the counterfactuals. Same seed → byte-identical output.

## 13. Revision 2: what was changed after the expert's remarks

| Remark | Change |
| --- | --- |
| Discharge at night | Discharge at 10:00–18:00 (Sec. 3) |
| Draws spread evenly over the day | Morning draw at 04–07 h + 1–3 extra in the ICU; morning results by 07–09 h (Sec. 4, 5) |
| Noise is uneven, false jumps at high values | CV 2–3 % with clipping, biological variability 2.5 %; rare single outliers (Sec. 2, 4) |
| Too fast a rise at zero GFR | `k` from the patient's GFR and volume of distribution; reduced generation and increased volume in acute illness (Sec. 2) |
| Anuria = a constant 5 mL/h | Zeros, irregular small volumes, more gaps at low urine output (Sec. 6) |
| "Spherical" rises without context | A precipitating drug with a realistic delay, ICU transfer on deterioration (Sec. 3) |
| RRT without breaks | Sessions with breaks — separate `RRT` records (Sec. 3, 7) |
| Gentamicin — after 1.5 days | Manifestation delays by drug (Sec. 3) |
| Figures | ICU band; points joined by collection time; date labels one per day |
