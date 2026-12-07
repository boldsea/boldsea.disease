# Stage 2 Demonstration

*Translated from the Russian original, which is not published in this repository.*

*Script and materials for R6: what to show, on which admissions, with which commands, and what each scene confirms. Only what is confirmed in document 15 is shown*

Revision 5 (listings from the run of AKI v2.9 + sepsis v1.2: M1, M3, M5, M9; rev. 4: M5; rev. 3: M1, M3; rev. 2: sepsis rule sources, explanation of the SOFA and urine output scores, the actor of case birth) · 22 November 2026 · to [16-stage-2-results.md](16-stage-2-results.md) (Sec. 4: reading rules, Sec. 6: what goes into the demonstration), [15-stage-2-claims.md](15-stage-2-claims.md), [14-stage-2-plan.md](14-stage-2-plan.md) (R6)

---

> **Historical snapshot (26 November 2026).** The listings and numbers were taken on AKI v2.9 and sepsis v1.2. The current models are AKI v2.13 and sepsis v1.4 (document 21). The inferences shown in the scenes have not changed since: the full run of 26 November compared outcomes and history on all sets with the reference of 23 November; the differences are only in new properties, birth packages (actor `registry`) and recommendations of resolved cases (document 21, Sec. 7). The listings are retaken with the command in Sec. 4; they have not been retaken. Rows Ye4 and Aa2 in Sec. 5 below are closed as of 26 November.

---

## 1. What we show and on what

Run: MIMIC-IV demo, stream v3, AKI v2.9 and sepsis v1.2 in one engine (`b36a4751`), 257 admissions (`out/r8/v29`). Against the run of AKI v2.6 + sepsis v1.1 (`out/r5/v26`, document 16, M6):
- v2.7 / v1.2 changed only 70 grounds: 69 are the choice among equal values (M3), one is the grounds of an AKI case (M1);
- v2.8 changes only the end of AKI episodes (Ss7.2, M5): `resolvedAt` in 11 cases;
- v2.9 makes the end revocable (M9): against v2.8, in 5 urine-output-only episodes the baseline grounds are empty. The values of the inferences are unchanged, and the demonstration admissions are not affected. The listings and the counterfactuals matched v2.8 exactly, except for the run labels and event identifiers: these depend on the model text.

Document 16, Sec. 5. In the scenes this changed only the `onsetSuspicion` formula (scene 2); creatinine gained the property `onRrt`.

For the presentation, sources were added in `model/sepsis-init.bsl` for the seven sepsis rules visible in the scenes (`RuleSource`, debt M4): suspicion and the SOFA window, Seymour 2016; renal score, Vincent 1996 / Singer 2016; SOFA increase and status, Singer 2016; onset and its grounds, Seymour 2016. `RuleSource` is data, not rules: it does not change inferences. This was checked. The four demonstration admissions were rerun with the sources on v2.6 / v1.1 and compared with `out/r5/v26` on every property of every individual, nested ones included: values, actors, `Cause`, recording time and replacements. On 26 068 paths there are 0 differences, and 0 on the four counterfactual variants as well. The listings below were taken from `out/r8/v29`. The model's own rules (the second hypothesis K7, "not assessable" S2) have no source in the guidelines, and they have no `RuleSource`. *Since 23 November (Ph6, document 16, M4)* every inference shown in the scenes has a source: the model's own rules have "Model rule" with the assumption number. The listings below were taken earlier and show the previous set of sources.

| Admission | Why this one | Scenes |
| --- | --- | --- |
| **M22987108** | Creatinine works both in the AKI case and in the renal SOFA; the renal SOFA takes the 24-hour urine output and the body weight from inferences of the AKI model; the AKI case began before the SOFA window, so sepsis has a second hypothesis | 1, 5, 6 |
| **M22081550** | Antibiotic at 04:00, culture at 12:00: suspicion is assigned retroactively when the second element of the pair arrives; ΔSOFA is revised after recognition | 2, 3, 6 |
| **M20973395** | Suspicions in the ICU, SOFA not assessable for respiration: the model says "not assessable", SQL says "no sepsis" | 4, 6 |
| M20790339 | Only for the comparison with SQL: the model finds sepsis outside the ICU (class `def:icu_only`) | 6 |

The materials are rebuilt with one command (about 2 s):

```bash
sh demo/make.sh
```

The script writes files per scene to `out/r6/demo/`: `1-*` … `6-*`. Abridged excerpts are given below: rule lines `⟦…⟧` are removed except where they matter, and long lines are cut.

*Translator's note.* The listings are program output and stay verbatim, with Russian words in them. Glossary of the recurring ones: «известно» = known at (commit time); «заменено» = replaced; «↻ в Cause прежнее: X» = the `Cause` holds the earlier value X; «прочитаны при отборе ещё N» = N more read during selection; «рождение» = birth; «на что работает» = what it feeds; «выводы на самой записи» = inferences on the record itself; «выводы других индивидов, где запись — значение» = inferences of other individuals where the record is the value; «конец прогона» = end of run; «табл.» = table; «Определения Sepsis-3» = Sepsis-3 definitions; «окно оценки SOFA» = SOFA assessment window; «начало инфекции» = infection onset; «подозрение на инфекцию» = suspected infection; «почки» = renal; «острый прирост SOFA» = acute SOFA increase. Annotations after `←` and in parentheses that were added for this document are translated.

## 2. Chain export (Aa1)

`eval/chain.cjs` builds the chain "inference → records → rule" from an export:

```bash
node eval/chain.cjs out/r5/v26/M22987108.json "SEPSIS M22987108" sepsisWithoutRenal --depth 3
```

- **Target.** An individual and its properties (nested ones with a dot: `sepsisOnsetAt.sepsisRecognitionDelay`). `$birth` is the birth of the individual. `--uses 1` is the reverse direction: which inferences of which models the record feeds.
- **View.** `--at <t>` builds the as-of-*t* view by the same logic as `eval/slice.cjs`: the event was recorded no later than *t* and not replaced by *t*. On K4 this logic gave 0 differences with a separate run of the stream cut at *t*, in 200 views. The export itself was checked the same way: on 40 views of R4 (`out/r4/k4-cut` against `out/r4/k4-full`) the chains of the sepsis case, the AKI case and the first antibiotic with `--audit 1 --depth 2` matched line by line in all 120 comparisons.
- **Rule.** Next to each engine inference stand the `Condition` / `SetValue` lines of its property from the BSL files recorded in the run's `meta`, and the model comment before the property. If there is a `RuleSource` with `ruleRef` "model / property", it is shown too. There are no model events in `Cause` (D7), so the rule accompanies the inference and is not a link of the chain.
- **Expansion.** Engine inferences are expanded down to `--depth`; stream records are leaves. If an inference has already appeared in the chain, it shows «(см. выше)» ("see above").

**Reading rules** (document 16, Sec. 4):

| Rule | How it appears in the export | Example |
| --- | --- | --- |
| 1. `Cause` by property → the current value, except for an `Immutable` inference | If `Cause` holds an event already replaced by *t*, the current value of the property is shown with the mark `↻ в Cause прежнее: X (известно …, заменено …)` ("the `Cause` holds the earlier X (known …, replaced …)"). For a Multiple property the whole current set is shown. An `Immutable` inference has no substitution: its grounds are what was there at the time of the inference | `sepsisWithoutRenal = 1` was recorded at `sofaDeltaWithoutRenal = 13`; now it is 14, the inference is the same (scene 5) |
| 2. Empty `Cause` → base + rule + commit time | `∅ из отсутствия: база …, правило …, к <время> искомого не было` ("∅ from absence: base …, rule …, by <time> the sought value was not there") | `AKICase.episodeStatus = open` (no `resolvedAt`) |
| 3. Nested properties → through the parent | `owner.parent.property` | `SEPSIS M22081550.sepsisOnsetAt.sepsisRecognitionDelay = 8.0 h` |

**Human view and full audit.** Everything that was read goes into `Cause` (document 02, Sec. 7). For a relation chosen with `MinBy` / `MaxBy` this means all candidates. The decisive grounds is the chosen individual, so the other candidates of the same kind are collapsed into one line: `прочитаны при отборе ещё 4: abx-…` ("4 more read during selection"). With `--audit 1` the whole `Cause` is exported. With `--json` the same chain is written in machine form (for the stand, Aa2).

## 3. Scenes

### Scene 1. One record, two models (K2)

*Question:* "If creatinine is counted both in AKI and in SOFA, is it one record or a copy?"

One record. The reverse direction from the creatinine 4.5 mg/dL of 06-22 11:54 (`1-uses-creatinine.txt`):

```
# на что работает scr-M22987108-95898 (Creatinine, observedAt 2146-06-22 11:54, value 4.5, доступно 2146-06-22 13:13)
выводы на самой записи:
  Model Creatinine: … baseline=3, absRiseMet=1, ratio=1.5, assessment=complete, stageScr=3
выводы других индивидов, где запись — значение:
  Model AKICase: 1
    AKI M22987108 N1.creatinineEvidence (известно 2146-06-22 13:13)
  Model Antibiotic: 6
    abx-M22987108-1.worstCreatinine (известно 2146-06-22 23:00)
    …
```

The stage on the record is an inference of the AKI model, with its rule and source (`1-chain-stageScr.txt`):

```
scr-M22987108-95898.stageScr = 3  [Creatinine; engine; известно 2146-06-22 13:13]
   RuleSource R-stageScr: KDIGO Clinical Practice Guideline for AKI, 2012, 2.1.2, табл. 2; ruleVersion 1
   ├─ scr-M22987108-95898 (…): value=4.5
   │  ├─ scr-M22987108-95898.ratio = 1.5        ⟦SetValue: $$.value / $$.baseline⟧
   │  └─ scr-M22987108-95898.absRiseMet = 1
   └─ AKI Settings: tolerance=0.000000001, scrAbs3=4.0, ratio3=3.0
```

The same record is the worst creatinine in the SOFA window for six of the 36 antibiotics of the admission. The sepsis renal score takes from the AKI model not only records but also its inferences: the 24-hour urine output `uo24h` and the body weight `weightKg` on the urine output record (`1-chain-sofaRenal.txt`):

```
abx-M22987108-1.sofaRenal = 4  [Antibiotic; engine; известно 2146-06-23 14:14]
   RuleSource R-sofaRenal: Vincent et al., Intensive Care Med 1996;22:707–710; Singer et al., JAMA 2016;315(8):801–810, табл. 1, SOFA, почки
   ├─ abx-M22987108-1.worstUrine = uo-M22987108-32359580-2146062318 (UrineOutput, observedAt 06-23 18:00, value 0)
   │     ├─ uo-…-2146062318.uo24h = 0.0067      ← inference of the AKI model on the urine output record
   │     ├─ uo-…-2146062318.weightKg = 86.2     ← inference of the AKI model (weight at the time of observation)
   │     └─ abx-M22987108-1.sofaWindowStart = 06-20 20:00
   │           RuleSource R-sofaWindowStart: Seymour et al., JAMA 2016;315(8):762–774, Methods, окно оценки SOFA
   └─ abx-M22987108-1.worstCreatinine = scr-M22987108-95898 (Creatinine, 06-22 11:54, value 4.5)
```

*What it shows:* the models do not share data by copying. The second model refers to the record and to the inferences of the first. If the record is corrected, the inferences of both models are recomputed, and this is visible from `Cause`. Over the whole run, 38 sepsis cases with a renal score share grounds with an AKI case, and `Cause` reaches it in all 38 (K2).

*What the scene does not show:* drug orders as one record. The vancomycin of this admission (`prescriptions` row 51514358) is fed by the adapter as two records: an antibiotic for sepsis and a nephrotoxin for AKI; all they share is `sourceRef` (`1-uses-prescription.txt`). This is how the adapter is built (R1). For the claim "one record, two models" creatinine and urine output are used.

### Scene 2. Confirmation by the future (K3, K5)

*Question:* "When did suspected infection begin, and when did the system realize it?"

M22081550: cefepime at 04:00, culture at 12:00. While there is no culture, there is no pair. At 12:00 the pair forms, and the suspicion time is assigned retroactively, 04:00 (`2-chain-onset.txt`):

```
SEPSIS M22081550.sepsisOnsetAt = 2186-11-13 04:00  [SepsisCase; engine; известно 2186-11-13 12:00]
   RuleSource R-sepsisOnsetAt: Seymour et al., JAMA 2016;315(8):762–774, Methods, начало инфекции
   └─ SEPSIS M22081550.onsetSuspicion = abx-M22081550-1 (CefePIME, startedAt 04:00)
         ⟦SetValue: MinBy(OrderBy(OrderBy($($Model == "Model Antibiotic", patient == $.patient, sepsisStatus == "met"), $It.$Value), $It.startedAt), $It.suspicionAt)⟧
         RuleSource R-onsetSuspicion: Seymour et al., JAMA 2016;315(8):762–774, Methods, начало инфекции
         ├─ abx-M22081550-1.sepsisStatus = met
         │     RuleSource R-sepsisStatus: Singer et al., JAMA 2016;315(8):801–810, Определения Sepsis-3
         │     └─ abx-M22081550-1.sofaDelta = 14  ↻ в Cause прежнее: 11 (известно 12:00, заменено 20:25)
         ├─ abx-M22081550-1.suspicionAt = 2186-11-13 04:00  [известно 12:00]
         │     # время подозрения — раньше из двух; назначается задним числом, когда приходит второй элемент пары
         │     RuleSource R-suspicionAt: Seymour et al., JAMA 2016;315(8):762–774, Methods, подозрение на инфекцию
         │     └─ abx-M22081550-1.cultureAfter = cx-M22081550-1714465 (Culture, observedAt 12:00, result negative)
         └─ прочитаны при отборе ещё 4: abx-M22081550-5, -4, -3, -2

SEPSIS M22081550.sepsisOnsetAt.sepsisRecognitionDelay = 28800 с (8.0 ч)
   ├─ sepsisOnsetAt.sepsisRecognizedAt = 2186-11-13 12:00  [Immutable]  ← Sim Clock: now=12:00
   └─ sepsisOnsetAt = 2186-11-13 04:00
```

(*Translator's note.* The model comment above `suspicionAt` reads: "suspicion time is the earlier of the two; it is assigned retroactively when the second element of the pair arrives". «с» and «ч» are seconds and hours.)

Onset 04:00, recognition 12:00, delay 8 h, by the Sepsis-3 definition: suspicion requires a pair, and its second element arrived at 12:00. By 12:00 five antibiotics out of six met the criterion (the sixth was started a day later), and the onset is taken from the earliest suspicion. `abx-M22081550-2` has the same time, 04:00, and the same onset moment. The choice among equals is set by the model (M3): the antibiotic started earlier, and with equal starts, by label. So the grounds is `abx-M22081550-1` under any feed order; the onset does not depend on the choice.

The birth of the case can be traced to the status (`2-chain-birth.txt`, a consequence of M6):

```
SEPSIS M22081550: рождение (SepsisCase)  [feed; известно 12:00]
   └─ abx-M22081550-1.openSepsis           (the package that created the case)
      └─ abx-M22081550-1.sepsisLabel       ⟦SetValue: $$.sepsisStatus == "met" ? Concat("SEPSIS ", …) : undefined⟧
         └─ abx-M22081550-1.sepsisStatus = met
```

*The actor `feed` in the first line.* The case individual is written not by the engine but by the package `openSepsis`: its value is a description of the new individual, and that description is written by the stream actor (question Ye4 to the architect, T-381, open). The decision on birth is made by a model rule: the `Cause` of the header leads to `openSepsis` and further to `sepsisStatus = met`, all of them `engine` inferences. For a figure caption: "the case was created by the package of the rule `openSepsis`; the actor `feed` on the header is a technical feature of the write, see Ye4".

**Counterfactual:** we remove the culture of the pair (`2-cf-remove-culture.txt`, variant `M22081550~cf1`). The onset stays at 04:00, recognition shifts to 12:10: another culture forms the pair with the same antibiotic, sputum collected at 12:10. One can see which culture the inference now rests on:

```
SEPSIS M22081550~cf1.sepsisOnsetAt = 2186-11-13 04:00  [известно 2186-11-13 12:10]
   …  abx-M22081550~cf1-1.cultureAfter = cx-M22081550~cf1-8748391 (Culture, observedAt 12:10, SPUTUM)
```

The other three variants of this admission do not change the inference: the antibiotic shifted 17 h earlier, the culture result delayed by 72 h, the worst GCS delayed by 24 h. Delaying the result cannot change anything anyway: the model reads the fact of collection, not the result (K5).

*Caveat:* the plan (R6) had the scene "a late culture revises the inference". The demo data have no such case: the culture result never determined the recognition moment (K5), and `suspicionAt` was never revised. A late culture **completes** the pair and assigns the suspicion time retroactively. That is the scene we show.

### Scene 3. The as-of-*t* view (K4)

*Question:* "What did the system know in the morning at 11:42? And at 12:00? And by evening?"

Views of one run on the onset antibiotic of M22081550 (`3-slices.txt`):

| Known as of | `suspicionAt` | `sepsisStatus` | `sofaDelta` |
| --- | --- | --- | --- |
| 11-13 11:42 | — | — | — |
| 11-13 12:00 | 04:00 (recorded at 12:00) | met | 11 |
| 11-13 20:00 | 04:00 | met | 11 |
| 11-14 00:00 | 04:00 | met | 14 (recorded at 20:25, after urine output) |

No restart is needed: the history of each property keeps what was recorded and when it was replaced. This is the same view that K4 checked on 200 views against a run of the stream cut at *t*: 0 differences. The view `M22081550@3` (as of 11:42) is one of six where the decisive inference in force at *t* was later revised.

*What it shows:* the answer to "what was known then" is not reconstructed from a log; it is the state of the graph at time *t*. The late inference (04:00) is not presented as known before 12:00.

### Scene 4. "Unknown" ≠ "no" (K6)

*Question:* "So M20973395 has no sepsis?"

`4-chain-notAssessable.txt`:

```
abx-M20973395-1.sepsisStatus = notAssessable  [Antibiotic; engine; известно 2185-06-16 03:00]
   ⟦SetValue: $$.sofaDelta >= @("Sepsis Settings").sepsisDelta ? "met" : Count($.sofaUnknown) > 0 ? "notAssessable" : "notMet"⟧
   RuleSource R-sepsisStatus: Singer et al., JAMA 2016;315(8):801–810, Определения Sepsis-3
   ├─ abx-M20973395-1.sofaUnknown = respiration  ↻ в Cause прежнее: liver (известно 03:00, заменено 03:19)
   ├─ abx-M20973395-1.sofaDelta = 1
   │     RuleSource R-sofaDelta: Singer et al., JAMA 2016;315(8):801–810, Определения Sepsis-3, острый прирост SOFA
   └─ Sepsis Settings: sepsisDelta=2
```

The threshold and the increase come from Sepsis-3, while the value "not assessable" is a decision of the model (S2), as the source's `rationale` says. Increase 1 at threshold 2, respiration not assessed in the window. One more point for respiration would give "yes", so there is no inference. mimic-code and the baseline implementation take an unassessed component as 0 and answer "no". Over the whole run there are 56 such suspicions in the ICU (K6).

Rule 1 is also visible here: the status was computed with the unknowns "liver, respiration". At 03:19 the liver arrived, the set shrank to "respiration", and the status stayed "not assessable". `Cause` holds the earlier event; the grounds is the current set.

### Scene 5. Two hypotheses (K7)

*Question:* "Is the renal SOFA increase sepsis or an AKI already under way?"

M22987108: the AKI case began on 06-14, the SOFA window is 06-20 20:00 … 06-23 20:00. The model does not choose between the hypotheses: both are current events with grounds (`5-chain-two-hypotheses.txt`):

```
SEPSIS M22987108.renalAlternative = AKI M22987108 N1 (AKICase, onsetAt 2146-06-14 04:20)
   ⟦SetValue: MinBy($($Base == "AKICase", patient == $.patient, onsetAt < @.onsetSuspicion.sofaWindowStart), $It.onsetAt)⟧
   ├─ abx-M22987108-1.sofaWindowStart = 2146-06-20 20:00  ← suspicionAt 06-22 20:00 − sofaBefore 48 h
   │     RuleSource R-sofaWindowStart: Seymour et al., JAMA 2016;315(8):762–774, Methods, окно оценки SOFA
   │     └─ suspicionAt ← cultureBefore = cx-M22987108-3839809 (observedAt 06-22 20:00, positive)
   └─ AKI M22987108 N1.onsetAt = 2146-06-14 04:20  [AKICase; известно 2146-06-14 06:54]
         └─ onsetObservation = scr-M22987108-95532 (Creatinine 2.3, 06-14 04:20)

SEPSIS M22987108.sepsisWithoutRenal = 1  [известно 2146-06-22 23:00]
   ⟦Condition: IsDefined($$.renalAlternative) && @.onsetSuspicion.renalDelta > 0⟧
   ⟦SetValue: $$.sofaDeltaWithoutRenal >= @("Sepsis Settings").sepsisDelta⟧
   └─ sofaDeltaWithoutRenal = 14  ↻ в Cause прежнее: 13 (известно 06-22 23:00, заменено 06-23 13:44)
         ├─ abx-M22987108-1.sofaDelta = 17  ↻ в Cause прежнее: 16
         └─ abx-M22987108-1.renalDelta = 3   ↻ в Cause прежнее: 2
```

*Since sepsis v1.3 (Ph10, document 16, Sec. 6b)* the model chooses between the hypotheses by order in time: in M22987108 AKI was under way at the start of the window, `renalAttribution` = aki, and `Cause` holds both hypotheses; the increase under this explanation is 14, and sepsis remains (`out/r10/demo/5-chain-attribution.txt`). The listing above is from the v1.2 run.

`renalAlternative` and `sepsisWithoutRenal` themselves have no source: this is the model's own rule (K7); Sepsis-3 does not have it. The window and the increase it rests on have sources. Sepsis stays sepsis without the kidneys too: the increase without the renal component is 14 at threshold 2. Both hypotheses are in the graph; neither revoked the other. The AKI grounds is the same chain as for the AKI case itself (scene 1).

### Scene 6. Comparison with SQL on the same admissions (K8)

`node eval/demo-compare.cjs out/r8/v29 M22987108 M22081550 M20973395 M20790339` (`6-compare.md`). The baseline implementation is our own implementation following the mimic-code conventions (R2); mimic-code is its SQL in DuckDB.

| Admission | Inference | Model | Baseline implementation | mimic-code SQL | Explanation |
| --- | --- | --- | --- | --- | --- |
| M22987108 | sepsis | yes, onset 06-22 20:00, ΔSOFA 17 (worst over the window 18, baseline 1) | yes, suspicion 06-22 20:00 | yes, suspicion 06-22 20:00, SOFA 11 in the first hour ≥ 2, max over the window 16 | The onset matches. The worst components over the window match: 18 and 18. The model adds the second hypothesis (K7): 14 without the kidneys |
| M22987108 | AKI | 1 case, onset 06-14 04:20, stage 3 | | stage 3, first 06-17 04:35 | The stage matches. mimic-code builds `kdigo_*` from the ICU stay (from 06-22 11:46) and sees creatinine from intime − 7 days = 06-15 11:46. The model's onset of 06-14 lies before this window (a stage 1 class, `reference/README.md`) |
| M22081550 | sepsis | yes, onset 11-13 04:00, ΔSOFA 14 (worst over the window 14, baseline 0) | yes, suspicion 11-13 04:00 | yes, suspicion 11-13 04:00, SOFA 8 in the first hour ≥ 2, max over the window 14 | The onset matches. The worst components over the window match: 14 and 14 |
| M22081550 | AKI | 1 case, onset 11-13 02:00, stage 3 | | stage 3, first 11-13 03:00 | The stage matches; the onset is within the 1 h step |
| M20973395 | sepsis | no inference: 4 suspicions in the ICU "not assessable" | no | no | K6: ΔSOFA 1, respiration not assessed; SQL takes 0 and says "no" |
| M20973395 | AKI | 1 case, onset 06-17 02:00, stage 2 | | stage 2, first 06-17 04:00 | The stage matches. Onset by urine output near the 0.5 mL/kg/h threshold, stage 1 class `hourly_vs_raw`: the model takes six hourly records 21:00–02:00, 240 mL / (81.8 kg × 6 h) = 0.489. mimic-code at 02:00 takes the raw rows from 20:00, 340 mL / (82 kg × 8 h) = 0.518, and crosses the threshold only at 04:00 (0.488). Body weight plays no role |
| M20790339 | sepsis | yes, onset 05-23 01:47, ΔSOFA 2 (worst 2, baseline 0) | — (no ICU) | no | `def:icu_only`: the antibiotic is outside the ICU, mimic-code does not assess such cases. The inference rests on the assumption "baseline zero" and is marked (K6) |

**Why the SOFA scores differ: 17 against 11, 14 against 8.** These are three different numbers, not a disagreement in assessment.

- **The model** gives the Sepsis-3 increase: the worst score of each component over the window −48 / +24 h minus the baseline (`sofaDelta`, source `R-sofaDelta`).
- **mimic-code** in `sofa_score` gives the 24-hour SOFA of the first hour of the window where it reached 2 (`sepsis3.sql` picks the row by `endtime` ascending). This is enough for the answer "yes", but it is not the maximum.
- **The maximum** of the 24-hour SOFA over the window in mimic-code is 16 and 14.

The sum of the worst components over the window from the hourly SOFA of mimic-code is 18 and 14. This is exactly the model's `sofaWorstTotal`. The components are scored the same way; only the reduction to one number and the subtraction of the baseline differ (in M22987108 the renal baseline is 1). The calculation is in `eval/demo-compare.cjs`, from `reference/mimic_code/out/sofa.csv`.

*What it shows:* the discrepancies with SQL are differences of definitions, and each is named by the model's grounds: which antibiotic, which window, which component was not assessed. Over the whole run all sepsis discrepancies are assigned to classes; there are no unexplained ones (K8).

## 4. How to rebuild from scratch

| Step | Command | Time |
| --- | --- | --- |
| Run of AKI + sepsis, all 257 | `node replayer/replay.cjs --stream ../../../data/mimic-iv-demo/stream-v3/stream.jsonl --with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl --label "ОПП v2.9 + сепсис v1.2" --jobs 4 --out out/r8/v29` | ≈ 15–19 min (v2.7: 810 s, v2.8: 1139 s on a loaded machine; 4 processes). v2.9: 3578 s on 6 processes on a heavily loaded machine; under equal load v2.9 is not slower than v2.8 (document 16, M9) |
| Counterfactual M22081550 | `node eval/sepsis-variants.cjs make out/r5/v26 <stream> out/r6/cf --only M22081550 --max-ms 1e9`; `node replayer/replay.cjs --stream out/r6/cf/stream.jsonl <the same --with> --jobs 4 --out out/r8/cf-run29` | 13–28 s |
| Report on the variants | `node eval/sepsis-variants.cjs report out/r8/v29 out/r8/cf-run29 out/r6/cf/variants.json` | — |
| Materials | `sh demo/make.sh` | ≈ 2 s |

`--only` in `sepsis-variants.cjs make` was added for R6: variants are built for the named admissions, not for a random sample. Report on the 4 variants: no violations of expectations.

## 5. What was not done and why

| No. | What | Status |
| --- | --- | --- |
| Aa1 ✓ | Chain export with reading rules | `eval/chain.cjs` (Sec. 2) |
| Aa2 | Visualization of `Cause` on the stand | The stage 2 stand set is built (`node stand/build.cjs`, document 21, Sec. 7); as of document 21 it had not been loaded into the live graph; according to the owner's message of 26 November 2026 the set has been loaded into the live graph of the stand and checked there; the protocol of that check has not been added to the repository. Before: the stand was not updated (the model on the stand is v2.1). A machine export `--json` is ready for it (`out/r6/demo/5-chain.json`) |
| M4 | Rule sources | Partially: for sepsis, 7 of 122 inferences, the ones in the scenes. No source has been accepted by the expert (`acceptedBy`), the same as `R-stageScr` in AKI. The full run of 257 admissions with sources is `out/r8/v29` |
| Ye4 | Actor of the case header | Does not hinder the demonstration (caption: scene 2): birth is traced by the `Cause` of the header (`$birth`) to the package event `openSepsis` / `openCase` and further to the status or stage (scenes 1, 2). **Closed on 24 November:** the header actor is `registry` (D-201, document 21, item 3.4); the listings below, taken earlier, still show `feed` |
| — | "A late culture revises the inference" | Does not occur on the demo (scene 2, caveat). Shown instead: confirmation by the future and the counterfactual with the culture removed |
| — | Comparison with SQL across all 257 | This is K8, document 15. Here only the admissions of the scenes |
