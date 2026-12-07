# Replayer

*Translated from the Russian original, which is not published in this repository.*

Feeds the canonical stream into the AKI model in availability-time order, with model clock ticks, and exports each patient's graph to JSON. Closes T1 (clock) and T2 (feed without the future); the design is described in [document 02, Sec. 6](../docs/02-implementation-in-bsl.md).

Runs on the in-memory `eventflow-core` engine, like the step 0 probes. This cannot be done on the stand via MCP: there is no writing on behalf of `feed` and `clock` and no graph reset (document 04, D1). The stand is needed to show finished exports.

## Running

Requires Node 18+ and a built `boldsea.loc` next to the project or next to one of its ancestors — so it is also found from a working copy in `.claude/worktrees/` (or the path in `BOLDSEA_ROOT`).

```bash
node replayer/sample/make-sample.cjs
```

```bash
node replayer/replay.cjs --stream replayer/sample/stream.jsonl --out out/smoke --label smoke
```

Run options:

| Option | What it does |
| --- | --- |
| `--model`, `--init` | Application file and initial values file (default `model/aki-course.bsl`, `model/aki-init.bsl`) |
| `--with <file>` | One more model as a separate package after the application, before init; can be repeated. Two models on one graph and the same observations (document 14, R0; `probe/plural/`). `meta.with` holds the file and its hash |
| `--set k=v,…` | Override `AKI Settings` parameters, for example `baselinePolicy=withPreAdmission` (sensitivity to Ss6) |
| `--oracle` | Oracle run: `availableAt := observedAt` (G4) |
| `--tick <sec>` | Tick step, default 3600 |
| `--tail <sec>` | Ticks after discharge, default `resolutionHold` |
| `--patients A,B` | Only these patients |
| `--cuts <file.json>` | Runs of the stream cut at *t*: `[{name, patient, until}]` — records with availability ≤ `until`, clock up to `until`; export `<name>.json`. The reference for the as-of-*t* view (document 15, K4; `eval/slice.cjs`) |
| `--jobs N` | In parallel in N processes; patients are independent |
| `--label` | Run label (model version, tuning iteration) |
| `--exact-end` | The last tick exactly at the end of the run (discharge or last record + tail): the final clock does not depend on when the last record arrived. Needed for the permutation run (document 21, Sec. 4) |
| `--allow-stale-dist` | Run on a stale engine build; the reason is written to `meta.engineStale` of the export |

Exit code 2 means that some patient has rejected records or a feed earlier than availability. Details are in that patient's export.

## Input stream (JSONL)

One line is one record. Required fields: `patient`, `model`, and for all records except the patient, `id` and `availableAt`. Time is strictly `YYYY-MM-DDTHH:MM:SS.sssZ`.

```json
{"patient":"P1","model":"Model Patient","admittedAt":"2150-03-01T00:00:00.000Z","dischargedAt":"2150-03-09T00:00:00.000Z"}
{"patient":"P1","model":"Model Creatinine","id":"scr-P1-3","observedAt":"2150-03-03T00:00:00.000Z","availableAt":"2150-03-03T02:00:00.000Z","setting":"inpatient","sourceRef":"gen:P1:3","value":1.6}
{"patient":"P1","model":"Model RRT","id":"rrt-P1-1","availableAt":"2150-03-03T22:00:00.000Z","startedAt":"2150-03-03T22:00:00.000Z"}
{"patient":"P1","model":"Model RRT","id":"rrt-P1-1","availableAt":"2150-03-04T18:00:00.000Z","endedAt":"2150-03-04T18:00:00.000Z"}
```

**Engine build (document 22, T6).** In the export `meta`:
- `engineCommit` — the commit `dist` was built from: the last commit that changed the sources of `eventflow-core` and `eventflow-bsl` (`src`, `genesis`, `package.json`, `tsconfig.json`);
- `engineHead` — HEAD of `boldsea.loc`; it can move ahead with documentation and frontend commits;
- `engineBuiltAt` — build time.

The replayer refuses to run if the sources of a package were changed after its `dist` was built — by a commit later than the build time or by an uncommitted edit. Then the package must be rebuilt (`npm run build`). `stand/build.cjs` checks the same way.

- `arriveAt` (optional field) — the feed moment instead of `availableAt`; it is not part of the package. It is written by `eval/permute.cjs`: the same facts arrive in a different order, but not earlier than their availability.
- The concept is taken from the application by model name, so new observation models need no change to the replayer.
- A repeated `id` is an **update**: only the mutable fields are written (for example, `endedAt`), and the record's `availableAt` serves only as the feed time.
- A patient is created together with their earliest record: outpatient history is available before admission.
- Package fields go in contract order, `value` last (D3). Order: `patient`, `admittedAt`, `dischargedAt`, `age`, `sex`, `observedAt`, `availableAt`, `setting`, `sourceRef`, `icdVersion`, `code`, `drug`, `startedAt`, `endedAt`, then the sepsis record fields `specimen`, `route`, `unit`, `flag`, `result`, `organism`, `resultAt` (adapter version 3) and `value`. Fields not in this list do not get into the package. Lines with `#` or a line break are rejected.
- The imputed baseline (`baselineImputed`) is not fed: the model computes it from `age`, `sex` and the `Model Diagnosis` records (AKI v2.15).

## Export

`<out>/<patient>.json`:

- `meta` — the model and its hash, init and its hash taking `--set` into account, mode, tick step, engine version, label, time;
- `summary` — cases (onset, stage, end), the number of rejected records and "no future" violations;
- `commits` — every write to the graph: number, label, actor, clock at the moment of writing, success;
- `rejections` — rejected records with engine diagnostics;
- `futureViolations` — records fed earlier than availability (must be empty);
- `events` — all graph events: `id`, `base`, `type`, `value`, `actor`, `model`, `cause`, `deleted`, `commit`, `deletedAt` — the number of the commit in which the event was revoked or replaced (`null` — in force; for the as-of-*t* view).

The `commit` field links an event to the write that caused it. Using it, the evaluation loop takes the last value of a property within one write: intermediate values inside a write are not a revision (document 02, Sec. 10). Nested properties (`basis`, `recognizedAt` …) are events whose `base` equals the `id` of the parent event.

`<out>/manifest.json` — run metadata and a summary over all patients.

## Export check

A check of "no future" and run integrity independent of the replayer (gate V1):

```bash
node replayer/check-export.cjs out/smoke --stream replayer/sample/stream.jsonl
```

- F1 — every record was fed at a clock ≥ its `availableAt` (by graph events);
- F2 — the same by the source stream, including updates by a repeated `id`;
- F3 — the clock is monotonic, there are no rejected records;
- F4 — the event actors are correct, no cause is taken from a later write.

Exit code 1 means there are violations. The check catches a forged feed moment: shifting a record's clock 10 h earlier gives F1 and F2.

## Test stream

`sample/make-sample.cjs` builds five patients from the step 0 probe scenarios. This is a check of the replayer, not the PoC synthetic data: that is built by the Python generator.

| Patient | Scenario | Result (model v2, `min7d`) |
| --- | --- | --- |
| S-RISE | Rise, stages 1 → 2, recovery | Stage 2, onset 03-03 00:00, end 03-05 12:00 |
| S-LATE | A late result shifts the onset | Stage 2, onset shifted to 03-02 16:00; in the oracle run the delay is 0 instead of 2 h |
| S-OLIG | Oliguria, weight, nephrotoxic drug, RRT with an end | Stage 3, onset 03-02 20:00 by urine output; the basis of stage 3 goes `inferred` → `observed` with the RRT start; `recReviewNephrotoxics = 1`; the RRT end is recorded |
| S-CKD | CKD, an outpatient value 30 days earlier | No case; "not assessable". With `withPreAdmission` — stage 0 |
| S-NOHX | No history | No case; "not assessable" |

The whole stream takes about 11 s, of which 9.4 s is the 96 h of hourly urine output of S-OLIG.

## Load stream

`sample/make-load.cjs [days] [patients]` — hourly urine output, creatinine every 12 h, an episode in the middle. Measurement on model v2: 14 days — 120 s and 7623 events per patient (10 days — 50 s).

## Next

- The evaluation loop (Python, T7) reads the exports: stages and transition moments, assignment by first appearance, delays.
- A measurement on a 14-day admission with hourly urine output (plan, step 1).
- Loading an export onto the stand to show the chains (T8).
