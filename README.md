# PoC "AKI Course": the disease course as an executable object in BSL / boldsea

*Translated from the Russian original, which is not published in this repository.*

A proof of concept: inferences about the course of a disease (case, stage, transition, revision, "not assessable") are events in a graph, with grounds (`Cause`), an actor and a time. Two models run on shared observations — acute kidney injury (AKI, KDIGO) and sepsis (Sepsis-3) — plus an SA-AKI model over their inferences. Data: a synthetic generator and the MIMIC-IV Clinical Database Demo 2.2.

**Goal of the PoC** (decision of 6 November 2026): the architecture of analysis in BSL and its optimisation. Clinical accuracy and review by a clinician are deferred.

**Status as of 26 November 2026:** the technical PoC is ready for finalisation. Claims Z1–Z10 and K1–K9 are confirmed, and the reproduction package runs with no discrepancies. What is left and what is not shown — [document 22](docs/22-readiness-audit-and-progress-report.md).

**Language.** The project was carried out and documented in Russian; `docs/` holds the English translations. Terms, label prefixes and the numbering of documents are fixed in the [glossary](docs/00-glossary.md). The code and the check output still print Cyrillic labels (З1, К5 …); the glossary maps them to the Latin ones (Z1, K5 …).

## Where to start reading

| Need | Document |
| --- | --- |
| Status, progress, problems, open questions | [document 22](docs/22-readiness-audit-and-progress-report.md) |
| Concept | [document 01](docs/01-concept.md) |
| Stage 1 results and claims | [document 12](docs/12-stage-1-claims.md), [13](docs/13-stage-1-results-and-debts.md) |
| Stage 2 results and claims | [document 15](docs/15-stage-2-claims.md), [16](docs/16-stage-2-results.md) |
| Engine decisions, speed | [document 21](docs/21-engine-decisions.md) |
| Demonstration (snapshot on AKI v2.9) | [document 19](docs/19-demonstration.md) |
| Terms and labels | [glossary](docs/00-glossary.md) |

Documents 02–11 are the early implementation concept and the step 0 check; documents 03 and 14 are the stage plans (archive).

## Contents

| Directory | What |
| --- | --- |
| `model/` | Models in BSL: AKI v2.15, sepsis v1.5, SA-AKI v1.1; validator `validate.cjs` |
| `generator/` | Generator of synthetic histories (`SPEC.md` is for the generator side only: "knowledge firewall") |
| `adapter/` | MIMIC-IV demo → canonical stream |
| `replayer/` | Replayer: in-memory engine, feed in availability-time order |
| `eval/` | Claim checks, export of the `Cause` chain (`chain.cjs`) |
| `reference/` | Independent reference implementations: KDIGO, mimic-code in DuckDB, Sepsis-3, bitemporal store |
| `bench/` | Speed measurements on short sets, and fingerprints |
| `repro/` | One-command reproduction package |
| `probe/` | Engine probes |
| `stand/` | Build of the kit for the boldsea stand (loaded into the stand's live graph and checked, as reported by the owner on 26 November) |

## Reproduction

Required: the `boldsea.loc` engine with its packages built, next to the project or at `BOLDSEA_ROOT`; MIMIC-IV demo 2.2; Python environments (see [repro/README.md](repro/README.md)).

```bash
sh repro/run.sh
```

A full run takes about 21 min with 6 processes. The result is `out/repro/summary.md`: the value of each claim, the expected value, ✓ / ✗.

## Language specification

`BSL-Spec-LLM.md` and the other BSL specifications are maintained in the engine repository: `boldsea.loc/docs/specs/`. This project holds no copy.

## Limitations

No review by a clinician; no `RuleSource` has been accepted by an expert; the data are synthetic plus 100 demo patients. The full list is in Sec. 7 of [document 22](docs/22-readiness-audit-and-progress-report.md).

## Data, engine and licence

- **MIMIC-IV demo** is not included. Download the MIMIC-IV Clinical Database Demo 2.2 from [PhysioNet](https://physionet.org/content/mimic-iv-demo/2.2/) into `data/` (see [adapter/README.md](adapter/README.md)). The only MIMIC-derived files in the repository are the short benchmark streams `bench/data/mimic-s.jsonl` and `bench/data/mimic-long.jsonl`, built from the demo by `adapter/mimic_demo.py`; the demo is distributed under the Open Data Commons Open Database License (ODbL) v1.0, and these files are subject to it.
- **The boldsea engine** (`boldsea.loc`) is a separate repository and is not included; running the models requires it.
- **Licence.** The code and the documents are under the [MIT License](LICENSE). The MIMIC-derived files `bench/data/mimic-*.jsonl` stay under ODbL v1.0 (see above); the boldsea engine is not covered.
