# Glossary and translation conventions

*English edition of the project documentation. The project was documented in Russian; the documents in `docs/` are translations made from 27 November 2026 (tag `poc-v1.0`, `e458e26`) and synchronised with the originals on 7 December 2026. The Russian originals are not published in this repository; where a translation and its original differ, the original wins.*

Every English document follows this file. Terms, label prefixes and file names below are fixed.

## 1. Document file names

| No. | Russian original (not published) | English (`docs/`) |
| --- | --- | --- |
| 00 | — | [00-glossary.md](00-glossary.md) |
| 01 | `01-Концепция.md` | [01-concept.md](01-concept.md) |
| 02 | `02-Реализация-на-BSL.md` | [02-implementation-in-bsl.md](02-implementation-in-bsl.md) |
| 03 | `03-План-и-ресурсы-PoC.md` | [03-poc-plan-and-resources.md](03-poc-plan-and-resources.md) |
| 04 | `04-Проверка-шага-0.md` | [04-step-0-check.md](04-step-0-check.md) |
| 05 | `05-Предложения-к-движку.md` | [05-engine-proposals.md](05-engine-proposals.md) |
| 06 | `06-Оценка-предложений-к-движку.md` | [06-engine-proposals-assessment.md](06-engine-proposals-assessment.md) |
| 07 | `07-Задание-эксперту-шаг-1.md` | [07-expert-brief-step-1.md](07-expert-brief-step-1.md) |
| 08 | `08-Отчёт-проверки-моделей-на-стенде.md` | [08-stand-model-check-report.md](08-stand-model-check-report.md) |
| 09 | `09-Изменения-модели-v2.1.diff` | not published (a diff of model v2.1 against v2) |
| 10 | `10-Результаты-изменений-движка.md` | [10-engine-changes-results.md](10-engine-changes-results.md) |
| 11 | `11-Оценка-эксперта-и-предложения-по-развитию.md` | [11-expert-review-and-development-proposals.md](11-expert-review-and-development-proposals.md) |
| 12 | `12-Заявления-этапа-1.md` | [12-stage-1-claims.md](12-stage-1-claims.md) |
| 13 | `13-Итоги-этапа-1-и-долги.md` | [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md) |
| 14 | `14-План-второго-этапа.md` | [14-stage-2-plan.md](14-stage-2-plan.md) |
| 15 | `15-Заявления-этапа-2.md` | [15-stage-2-claims.md](15-stage-2-claims.md) |
| 16 | `16-Итоги-этапа-2.md` | [16-stage-2-results.md](16-stage-2-results.md) |
| 17 | `17-Оценка-эксперта-этапы-1-2.md` | [17-expert-review-stages-1-2.md](17-expert-review-stages-1-2.md) |
| 18 | `18-Анализ-проекта-и-рекомендации-PoC.md` | [18-project-analysis-and-poc-recommendations.md](18-project-analysis-and-poc-recommendations.md) |
| 19 | `19-Демонстрация.md` | [19-demonstration.md](19-demonstration.md) |
| 20 | `20-Вопросы-архитектору-движка.md` | [20-questions-to-engine-architect.md](20-questions-to-engine-architect.md) |
| 21 | `21-Решения-по-вопросам-движка.md` | [21-engine-decisions.md](21-engine-decisions.md) |
| 22 | `22-Аудит-готовности-и-отчёт-о-ходе.md` | [22-readiness-audit-and-progress-report.md](22-readiness-audit-and-progress-report.md) |
| 23 | `23-План-статьи-и-задания-агентам.md` | [23-article-plan-and-agent-tasks.md](23-article-plan-and-agent-tasks.md) |

Directory READMEs, `generator/SPEC.md` and `reference/sepsis/EFFORT.md` are English translations as well; their Russian originals are not published.

The BSL specifications live in the engine repository (`boldsea.loc/docs/specs/`) and are not part of this project. The source texts (`info/`) and the article drafts (`docs/article/`) mentioned in the documents are not published.

## 2. Labels of claims, checks and items

Labels keep their numbers. The Cyrillic prefix is replaced by a Latin one. Six prefixes get two letters, because the same documents already use single Latin letters for other things (stand report items [F1]–[F13] and [O1]–[O4], stand scenarios P1–P5, engine items E1–E6, probe scenarios S1–S6, model assumptions [S1]–[S5] and [A1]–[A3]). Latin labels that come from code, model comments or engine reports stay as they are.

| Russian | English | Example |
| --- | --- | --- |
| З | Z | З1 → Z1 |
| К | K | К5 → K5 |
| Т | T | Т16 → T16 |
| М | M | М9 → M9 |
| Д | D | Д5 → D5 (not to be confused with engine decisions `D-183`, written with a hyphen) |
| Г | G | Г1 → G1 |
| Р | R | Р6 → R6 |
| В | V | В1 → V1 |
| Б | B | Б1 → B1 |
| Св | Sv | Св3 → Sv3 |
| Ф | Ph | Ф8 → Ph8 |
| Е | Ye | Е4 → Ye4 |
| С | Ss | С7.2 → Ss7.2 |
| А | Aa | А5 → Aa5 |
| О | Oo | О1 → Oo1 |
| П | Pp | П1 → Pp1 |

Suffixes stay: `Е1b` → `Ye1b`, `Т434.А1` keeps the engine ticket `T-434` and maps only Cyrillic letters. Ranges map the same way: «З1–З10» → "Z1–Z10".

**The code and the check output still use the Cyrillic labels.** `eval/*.cjs`, `repro/run.sh` and `out/repro/summary.md` print «З1», «К5» and so on. Use the table above to match them.

Patient and admission identifiers (`M22987108`, `P0042`) and engine tickets (`T-438`, `D-201`) are not labels and never change.

## 3. Terms

### 3.1. Event semantics and the engine

| Russian | English | Note |
| --- | --- | --- |
| событийная семантика | event semantics | |
| исполняемая онтология | executable ontology | |
| событие | event | Base / Type / Value / Cause / Actor |
| основание (`Cause`) | grounds | The `Cause` field of an event. "provenance" only when comparing with provenance systems (W3C PROV, FHIR Provenance) |
| цепочка оснований, цепочка `Cause` | grounds chain, `Cause` chain | |
| актор | actor | |
| индивид | individual | BSL term |
| свойство | property | BSL term |
| отношение | relation | BSL term |
| правило | rule | |
| источник правила (`RuleSource`) | rule source | |
| модальность (основания), `basis` | basis | observed / inferred / default |
| вывод | inference | A derived event; "conclusion" only in the everyday sense |
| вывод из отсутствия | inference from absence | |
| статус поиска | search status | |
| «неизвестно» ≠ «нет» | "unknown" ≠ "no" | |
| «не оценивается» | not assessable | |
| исходный 0 | baseline zero | stage 0 by default |
| акт | act | e.g. "episode end act" |
| отзыв | revocation | an event that withdraws an earlier value; verb: revoke |
| пересмотр | revision | verb: revise |
| событие очистки | clearing event | |
| пробуждение | wake-up | |
| подписка | subscription | |
| окно | window | |
| заморозка (окна) | freeze, frozen window | |
| неподвижная точка | fixed point | |
| граф (событий) | event graph, graph | |
| движок | engine | boldsea engine `boldsea.loc` |
| движок в памяти | in-memory engine | |
| стенд | the stand | the live boldsea server with a shared graph |
| модель | model | a BSL model |
| модель над выводами | model over inferences | SA-AKI over AKI and sepsis |
| плюральность | plurality | several models on one graph |
| композиция моделей | model composition | |
| редакция модели | model revision (`modelSha`) | |

### 3.2. Time

| Russian | English |
| --- | --- |
| время доступности (`availableAt`) | availability time |
| время наблюдения | observation time |
| время записи | recording time |
| три времени | three times |
| срез «известно к *t*» | as-of-*t* view |
| подача по времени доступности | feed in availability-time order |
| без заглядывания в будущее | no look-ahead |
| поздний результат, поздние данные | late result, late data |
| порядок прихода | arrival order |
| перестановка порядка прихода | arrival-order permutation |
| часы, тик | clock, tick |
| битемпоральная база | bitemporal store / bitemporal database |

### 3.3. Clinical

| Russian | English |
| --- | --- |
| ОПП (острое повреждение почек) | AKI (acute kidney injury) |
| «Течение ОПП» (название PoC) | "AKI Course" |
| течение заболевания | disease course |
| случай | case |
| эпизод | episode |
| стадия | stage |
| переход | transition |
| исходный уровень (креатинина) | baseline |
| креатинин | creatinine |
| диурез | urine output |
| ЗПТ (заместительная почечная терапия) | RRT (renal replacement therapy) |
| ХБП | CKD |
| ТХПН, ESRD | ESRD |
| ОРИТ | ICU |
| госпитализация | admission (hospital admission, `hadm_id`) |
| пребывание в ОРИТ | ICU stay |
| посев | culture |
| антибиотик | antibiotic |
| подозрение на инфекцию | suspected infection |
| SOFA, Sepsis-3, KDIGO, SA-AKI | unchanged |
| клиницист, врач | clinician |
| допущение | assumption |

### 3.4. Project

| Russian | English |
| --- | --- |
| замысел | concept, idea |
| проверка замысла | proof of concept (PoC) |
| этап (1, 2) | stage (1, 2) |
| шаг (0, 1) | step (0, 1) |
| заявление (проверяемое) | claim |
| подтверждено / частично / не подтверждено | Confirmed / Partially confirmed / Not confirmed |
| долг | debt (item) |
| эталон, эталонная реализация | reference implementation |
| базовая реализация | baseline implementation |
| генератор | generator |
| сторона генератора / сторона модели | generator side / model side |
| стена знаний | knowledge firewall |
| адаптер | adapter |
| канонический поток | canonical stream |
| проигрыватель | replayer |
| прогон | run |
| замер | measurement |
| отпечаток (состояния) | (state) fingerprint |
| пакет воспроизведения | reproduction package |
| ожидаемое | expected |
| эксперт, оценка эксперта | expert, expert review |
| задание | brief, task |
| синтетика | synthetic data |
| MIMIC-IV demo | MIMIC-IV demo (MIMIC-IV Clinical Database Demo 2.2) |

### 3.5. Terms fixed during translation

| Russian | English | Note |
| --- | --- | --- |
| базовая реализация, «база» (сокращение) | baseline implementation, bitemporal baseline implementation | Never a bare "baseline": that word is reserved for the creatinine baseline (`baselineObservation`, `caseBaseline`) and baseline SOFA |
| расчётный исходный уровень (MDRD) | imputed baseline | `baselineImputed` |
| признак ХБП | CKD sign | `ckdSign` |
| протокол исследования (исключения из когорты) | study protocol | |
| отнесение (записи к случаю) | assignment | |
| рождение случая, узел рождения | case birth, birth node | |
| ворота (рождения) | (birth) gate; gates V0–V3 | |
| заголовок случая | case header | |
| основание случая | case grounds | |
| отношение-основание | grounds relation | |
| отношения-свидетельства, свидетельства | evidence relations, evidence | |
| решающая причина | deciding cause | |
| охрана (в `Condition`) | guard | |
| защёлка | latch | |
| удержание, окно удержания | hold, hold window | |
| отметка очистки | clearing mark | |
| опора (акта) | support | |
| залипание | sticking, stuck values | |
| осиротевший случай | orphaned case | |
| тихий строгий промах | silent strict miss | |
| отсечение (подписчиков, пробуждений) | pruning | |
| допуск (фаза движка), среда допуска | admission phase, admission environment | engine sense; arithmetic «допуск» is `tolerance` |
| пакет (работ движка) / пакет (запись BSL) | package / batch | |
| заморозка окон | window freeze | |
| оракульный прогон | oracle run | |
| контрфактика | counterfactuals | |
| сверка | cross-check | |
| выгрузка (цепочки) | (chain) export | |
| лента случая | case timeline | |
| подтверждение будущим | confirmation by the future | |
| правка (модели) | edit | «пересмотр» is "revision" |
| комплект (стенда) | (stand) kit | |
| трудоёмкость | effort | |
| руководитель | project lead | |
| разработчик данных | data developer | |
| ТЗ | spec | |
| Вариант А / Б (статьи, документ 22) | Option A / Option B | option letters, not labels |
| Часть А / Б / В (документ 07) | Part A / Part B / Part V | part letters, not labels |
| разд. 6а / 6б / 6в | Sec. 6a / 6b / 6c | |
| ОБП | AKD | |
| СКФ, рСКФ | GFR, eGFR | |
| САД | MAP | |
| ЧСС | heart rate | |
| ИВЛ | mechanical ventilation | |
| НПВС, иАПФ / БРА | NSAIDs, ACE inhibitors / ARBs | |
| приёмное отделение | emergency department | |

## 4. Writing conventions

- Short sentences, tables, numbers with their sources — as in the originals.
- Cross-references: «документ 16» → "document 16"; «разд. 10.4» → "Sec. 10.4"; «ред. 9» → "rev. 9"; «п. 3.7» → "item 3.7"; «см.» → "see".
- Dates in English: "27 November 2026".
- Decimal comma becomes a decimal point: «0,62» → "0.62"; «1,42 млн» → "1.42 M"; «21 мин» → "21 min"; «с» (seconds) → "s"; «ч» → "h".
- Identifiers, file paths, commands and program output stay verbatim. Russian comments inside BSL or code listings in a document are translated; identifiers are not. Cyrillic in quoted program output stays as is and gets an English gloss when it matters.
- Struck-through items (`~~…~~`) and bold verdicts are kept.
