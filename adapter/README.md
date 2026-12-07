# MIMIC-IV demo adapter → canonical stream

*Translated from the Russian original, which is not published in this repository.*

Converts the [MIMIC-IV Clinical Database Demo 2.2](https://physionet.org/content/mimic-iv-demo/2.2/) into the PoC canonical stream (T6; document 02, Sec. 3; format: [replayer/README.md](../replayer/README.md)). Python 3.9+ standard library only.

```bash
python3 -I adapter/mimic_demo.py
```

By default it reads `data/mimic-iv-demo/mimic-iv-clinical-database-demo-2.2/` and writes to `data/mimic-iv-demo/stream/`:

- `stream.jsonl` — the stream of all included admissions;
- `index.csv` — per admission: included or not and why, ICU stays (`stay_id`), number of records by kind, imputed baseline;
- `report.json` — totals and all adapter rules (codes, lists, constants).

## Data

- Source: PhysioNet, `mimic-iv-clinical-database-demo-2.2.zip` (16 MB), downloaded on 5 November 2026; the checksums of all 34 files matched `SHA256SUMS.txt`.
- License: Open Data Commons Open Database License v1.0 (`LICENSE.txt` in the archive). No credentialing is needed.
- 100 patients, 275 admissions, 140 ICU stays.

## Mapping

| Stream | Source | Rule |
| --- | --- | --- |
| Patient `M<hadm_id>` | `hosp.admissions` | `admittedAt` = min(`admittime`, `edregtime`): emergency department tests belong to the admission. `dischargedAt` = `dischtime` |
| `age`, `sex` of the patient | `hosp.patients` | Age at admission: `anchor_age` + (admission year − `anchor_year`), which is how MIMIC gives age after de-identification; sex is `gender`. The imputed baseline (MDRD at eGFR 75) and the CKD sign are computed by the model (AKI v2.15); before that the adapter computed them |
| `Model Diagnosis` | `hosp.diagnoses_icd` | All ICD codes of this and earlier admissions of the subject, with no filtering by a code set: `icdVersion`, `code`. `observedAt` is the admission time of that admission, `availableAt` its discharge: codes are assigned at discharge, so the model does not know a code of the current admission before discharge |
| `Model Creatinine` | `hosp.labevents`, itemid 50912 (mg/dL) | `observedAt` = `charttime`, `availableAt` = `storetime` (not earlier than `charttime`). During the stay: `inpatient` (with the `hadm_id` of this admission or without `hadm_id`). History for 365 days before admission: without `hadm_id` — `outpatient`, earlier admissions — `inpatient`. Tests of other admissions inside the stay are not taken |
| `Model UrineOutput` | `icu.outputevents`, itemid as in mimic-code (`226559` Foley etc.; `227488` is subtracted) | The volume of a record is spread evenly over the interval since the previous record of the stay (for the first, since `intime`) and split into hours. Only a fully covered hour counts; `availableAt` is the `storetime` of the last covering record. An interval longer than 24 h is not spread (the hours are missing). A negative hour total → 0 |
| `Model Weight` | `icu.chartevents` 226512, 224639 (kg), 226531 (lb → kg) | `availableAt` = `storetime`; values outside 20–300 kg are discarded |
| `Model RRT` | `icu.procedureevents` 225802 CRRT, 225803 CVVHD, 225805 PD, 225809 CVVHDF, 225955 SCUF, 225441 Hemodialysis | The start is available at the moment of start, the end at the moment of end (an update by the same `id`) |
| `Model Nephrotoxic` | `hosp.prescriptions`, systemic routes | A list by substring of the drug name; the class is written to `drug`: glycopeptides, aminoglycosides, NSAIDs, amphotericin, acyclovir / ganciclovir / foscarnet / cidofovir, tenofovir disoproxil (not alafenamide), polymyxins, calcineurin inhibitors, piperacillin / tazobactam, platinum agents, ifosfamide, methotrexate ≥ 500 mg IV, IV bisphosphonates, pentamidine, lithium, hydroxyethyl starch, IV immunoglobulin, iodinated contrast; ACE inhibitors / ARBs are a separate class `hemodynamic-*` (V.2). Aspirin is not on the list. Start and end of the prescription |

## Version 3: sepsis records (`--scope all`)

For the sepsis model (document 14, R1):

```bash
python3 -I adapter/mimic_demo.py --scope all --out data/mimic-iv-demo/stream-v3
```

Without `--scope all` the adapter writes the version 2 stream byte for byte, as before. The version 3 stream is the same AKI records (after selecting the AKI models it matches v2 line by line) plus new records. The set of new records follows the inputs of the mimic-code concepts `suspicion_of_infection` and `sofa` (`303d26c`) and was checked against them in R2: `reference/mimic_code/records.py`; the result is in the mimic-code reference implementation README, section "v3 stream records". The record models in BSL are in `model/sepsis-records.bsl`; they are loaded next to AKI (`replay.cjs --with`).

| Stream | Source | Rule |
| --- | --- | --- |
| `Model ICUStay` | `icu.icustays` | Start (`intime`) and end (`outtime`) — an update by the same `id`. The unit of mimic-code `sofa` / `sepsis3` |
| `Model Antibiotic` | `hosp.prescriptions` | As in mimic-code `antibiotic`: a substring of the drug name from its list (152 substrings, including mupirocin, amphotericin, anidulafungin; fluconazole, micafungin, tigecycline are not there), without `drug_type = BASE`, without routes `OU`, `OS`, `OD`, `AU`, `AS`, `AD`, `TP` and routes containing `ear` / `eye`, without the forms "cream", "gel", "ophth oint", "desensitization"; a row without a route is not taken. `drug`, `route`. Available from the start of the prescription; the end is an update |
| `Model Culture` | `hosp.microbiologyevents`, by `micro_specimen_id` | Cultures of the subject from 72 h before admission to discharge (the "culture → antibiotic" window). Collection: `observedAt` = `availableAt` = `charttime`; if only a date is present, start of day and `flag: dateOnly` (6 % of records). The result is an update by the same `id`: `positive` at the first `storetime` of a row with an organism (`organism` is a list), otherwise `negative` at the last `storetime`. Organism `CANCELLED` and `org_itemid` 90856, 90760 do not count as growth (as in mimic-code). A culture without a result stays without an update |
| `Model Platelets`, `Model Bilirubin` | `hosp.labevents` 51265, 50885 | During the stay; `availableAt` = `storetime` |
| `Model PaO2` | `hosp.labevents` 50821 | Arterial blood only (specimen type 52033 = `ART.`) |
| `Model FiO2` | `hosp.labevents` 50816 (with `specimen`), `icu.chartevents` 223835 | A fraction; values > 1 are divided by 100. Only (0.2; 1] and [20; 100] are taken, as in mimic-code `bg`: everything else is not FiO₂ |
| `Model MAP` | `icu.chartevents` 220052, 225312 (`flag: invasive`), 220181 (`noninvasive`) | mmHg, only 0 < MAP < 300 (as in mimic-code `vitalsign`); `availableAt` = `storetime` |
| `Model GCS Eye` / `Verbal` / `Motor` | `icu.chartevents` 220739, 223900, 223901 | By component, without the total. "No Response-ETT" — `flag: unable` (intubated) |
| `Model Vasopressor` | `icu.inputevents` 221906, 221289, 221662, 221653, 221749, 222315 | An infusion segment: `drug`, `value` — the rate without rounding (the SOFA threshold of 0.1 µg/kg/min is strict), `unit`. `sourceRef` = `mimic:inputevents:<stay_id>:<orderid>:<itemid>`: the stay comes from the row, not from the time (an infusion can start before `intime`). The start is available at the moment of start, the end is an update (as with RRT) |
| `Model Ventilation` | `icu.procedureevents` 225792, 225794 (`flag`) | Start and end; `sourceRef` with `stay_id`, as for vasopressors. **Difference from mimic-code:** there mechanical ventilation is derived from ventilator settings (`ventilation`), here from procedures. By the R2 check, invasive ventilation is present in 53 admissions on both sides, in 3 only in the stream, in 1 only in mimic; 4811 hours against 4265, 4186 in common. Kept as is: a procedure is a record with a start and an end, while the mimic status is an inference from the settings |

Totals (19 November 2026, after the R2 check): 56 973 records, of which 37 350 are new. Antibiotics 1754, culture records 2274 (collections and results), MAP 14 168, FiO₂ 1875, GCS 9667, vasopressors 3374. Before the check there were 57 054: antibiotics 1812 (extra antifungals, tigecycline, daptomycin, ertapenem; mupirocin was missing), MAP 14 187 (values outside 0–300). Exact numbers are in `report.json` (`scope: all`, `rules.sepsis`). Columns `antibiotic`, `culture` were added to `index.csv`.

## Exclusions — study protocol

Adapter version 2 (5 November 2026) — per expert decision D10.4 (document 07).

These are cohort inclusion criteria, not a conclusion about an included patient: an excluded admission never enters the stream, and the model states nothing about it. The rules below are therefore part of the study protocol, as in any retrospective MIMIC study, and stay in the adapter. The creatinine rise in the early-RRT rule is computed here by KDIGO for selection, not for staging. Everything the model concludes about an included patient is computed in BSL (document 21, section 10).

Codes of chronic dialysis or ESRD: ICD-10 `Z992`, `N186`, `Z49*`, `Z9115`, `I120`, `I1311`, `I132`; ICD-9 `V4511`, `V4512`, `V56*`, `5856`, `40301`, `40311`, `40391`, `40402`, `40403`, `40412`, `40413`, `40492`, `40493`. Codes of the current admission are assigned at discharge, so a patient whose AKI became dialysis-dependent also gets them. Hence the rule:

- **excluded** if such a code is present in an earlier admission of the subject — 10;
- **excluded** if RRT started in the first 24 h after admission without a preceding creatinine rise (≥ 0.3 mg/dL within 48 h or ≥ 1.5 × the 7-day minimum) — 2. The RRT start is taken from `icu.procedureevents` and from `hosp.procedures_icd` (39.95, 54.98, 5A1D*; only a date there — taken as start of day), because dialysis outside the ICU is visible only in the second source;
- **kept with the flag** `esrd_dx_current_review` in `index.csv` (column `flags`) if the code is only in this admission — 3: M21101111, M22999601, M24698912. A clinician reviews them;
- a kidney transplant (`Z940`, `V420`) is not excluded, flag `kidney_transplant` (none in the demo).

In addition, an admission with no creatinine during the stay and no urine output is excluded — 6.

Total: **257 admissions** (was 255): 6043 creatinine values, 11 288 hours of urine output, 791 weight measurements, 36 RRT records (starts and ends), 1208 nephrotoxic drug records; an imputed baseline was fed for 60 (was for all 255). Exact numbers are in `report.json`.

## Assumptions to be confirmed

| Assumption | Why | Who confirms |
| --- | --- | --- |
| Urine output is spread over the interval since the previous record | In MIMIC a record is a volume for an arbitrary interval; the hourly model needs hours. mimic-code computes the rate in a similar way (time since the previous record) | Reference implementation (comparison with `kdigo_uo`) |
| The RRT start is available at the moment of start | `storetime` in `procedureevents` is set at the end; the RRT start is visible at the bedside at once | Expert: accepted (V.1) |
| The list of nephrotoxic drugs, including ACE inhibitors/ARBs | Lists in the literature differ | Expert: accepted with additions (V.2) |
| Dialysis outside the ICU is not fed into the stream | `hosp.procedures_icd` has only a date, without start and end times; it is used only in the exclusion rule | Project lead; the model does not see such RRT |
| "High-dose" methotrexate — a single dose ≥ 500 mg IV | Body surface area cannot be computed in the demo | Expert |
| MIMIC time is treated as UTC | Dates are shifted during de-identification; only differences matter | — |

## Run through the model

Version 2 stream, model v2, 6 November 2026: all 257 admissions passed the replayer with no rejected records and no "no future" violations. 86 min in 9 processes on 10 cores: median 32 s, 90th percentile 456 s, maximum 2620 s (slower than before because of 9 processes on 10 cores). AKI cases in 114 (maximum stage 1/2/3: 45/38/31), repeat episodes in 13. For the 255 earlier admissions the inferences did not change: the imputed baseline is not used under the main policy `min7d`. Added: M22999601 (no cases) and M24698912 (stage 3, one episode; the reference implementation has three episodes, mimic-code has stage 0; under manual review). Export: `out/mimic-demo-v2s/`.

Version 1 stream, model v2, 5 November 2026: all 255 admissions passed the replayer with no rejected records; `replayer/check-export.cjs` found no "no future" violations. 60 min in 6 processes on 10 cores (other runs were going on in parallel): median 15 s, 90th percentile 164 s, maximum 862 s. AKI cases in 113 admissions (maximum stage 1/2/3: 45/38/30), repeat episodes in 13. Export: `out/mimic-demo-v2/`. This is not a comparison: the model is not frozen yet; comparison with the reference implementation is step 5.

## Unit of analysis and comparison with mimic-code

The model and the stream work per admission, while the mimic-code concepts `kdigo_*` work per ICU stay (`stay_id`). For the comparison at step 5 it is restricted to the stay windows from `index.csv`; urine output outside the ICU is absent in both.
