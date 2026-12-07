# Performance measurements on short sets

*Translated from the Russian original, which is not published in this repository.*

A full run of the MIMIC demo takes about an hour, so there are three short sets for experiments on optimizing the model, the replayer and the engine. All three together run in about 3 minutes in 4 processes. The sets are for speed: accuracy is not evaluated on them.

```bash
python3 -I bench/make-bench.py
```

```bash
node bench/run.cjs --label v2.1
```

```bash
node bench/run.cjs --label my-try --model path/to/model.bsl --init path/to/init.bsl --base v2.1
```

## Sets (`bench/data/`)

| Set | Content | What it loads |
| --- | --- | --- |
| `mimic-s` | 12 MIMIC demo v2 admissions of different profiles: stage 3 by urine output, two episodes, RRT, long outpatient history, no ICU, 14–16 days | All branches of the model on real data |
| `mimic-long` | M23559586: 7 days in the ICU with hourly urine output (68 hours) and 80 creatinine values, 65 of them in the history | Cost growth with series length |
| `train-s` | 8 synthetic admissions from the training set, including two with RRT | Synthetic data; tune and test are not used in measurements |

The content is fixed in `make-bench.py` so that measurements of different versions are comparable.

## Tools

- `run.cjs` runs the replayer over the sets and checks "no future". It writes the time to `bench/out/<label>/timing.json`; per patient it takes `meta.wallMs` of the export. With `--base` it compares the final state with an earlier measurement. Arguments after `--` are passed to `replayer/replay.cjs`, for example `-- --ticks-from first`.
- `compare.cjs` compares two exports by the final state of the graph. For each key "individual | property" (for nested ones, via the parent event) it checks:
  - `final` — the last value;
  - `history` — the set of values the property took;
  - the number of events per property.

  - `новых значений` ("new values") — keys where B has a value that A did not have. If it is 0, the change only removed drafts or revisions.

  Exit code 1 means there are `final` differences. An optimization that must not change the meaning has to give `final: 0`, `history: 0`.
- `fingerprint.cjs` keeps fingerprints of exports in git instead of the exports themselves (those are outside git and not present in every working copy). Keys and values are the same as in `compare.cjs` (the shared module `state.cjs`). A fingerprint contains hashes of `final` and `history` per patient and per property, and the number of model events. `run.cjs` writes it to `bench/out/<label>/fingerprint.json`. With `--base` it compares by exports if they are available locally, and otherwise by fingerprint. A fingerprint shows which patients and properties differ; details come from `compare.cjs` on the exports.

  ```bash
  node bench/fingerprint.cjs check eval/fingerprints/v2.5-7ebc63a9.json train=out/eval/train
  ```

  Reference fingerprints: `bench/out/v2.5`, `v2.5-eng435`, `v2.5-eng7ebc` (measurement sets) and `eval/fingerprints/v2.5-7ebc63a9.json` (the check runs of document 12: train, train-oracle, cf-base, cf-var).
- `models/aki-course-v2.bsl`, `-v2.1`, `-v2.2`, `-v2.3`, `-v2.4` (and `aki-init-*`) — earlier model versions for comparison.
- `make-scrfreeze.py`, `make-engB.py` — how the v2.2 and v2.3 experiments were built.

## Measurements (6 November 2026, 10 cores, 4 processes; "sum" is the time of all patients)

Engine: "1.1" — `eventflow-core` before packages A and B; "B" — commit `528eb2ff` (D-183, D-184; document 10); "C₁₋₂", "C₁₋₅", "C₁₋₇" — package C branches (D-185) after stages 1–2, 1–5 and 1–7; "C+438" — package C with the T-438 speed reserves (`ddfb9411`, merged into the engine `main`); "+435" — the same plus T-435 (`4a6af705`, package B branch, not merged as of 7 November); "`7ebc63a9`" — the engine `main` on 19 November (T-435 merged, D-186…D-189). Another engine is set with the `BOLDSEA_ROOT` variable, for example `BOLDSEA_ROOT=…/boldsea.loc/.claude/worktrees/t434-pkg-c-topo-042453 node bench/run.cjs --label x --base v2.4`. Since 6 November the replayer writes the engine build commit and time to the export `meta`, and `run.cjs` writes them to `timing.json`.

| Label | Engine | What changed | mimic-s | train-s | mimic-long | Against the previous one |
| --- | --- | --- | --- | --- | --- | --- |
| `v2` | 1.1 | Model v2, ticks from the first record | 106.6 s | 258.0 s | 76.2 s | — |
| `v2-ticks` | 1.1 | Replayer: regular ticks only from admission (default) | 56.5 s | 196.5 s | 62.2 s | −47 / −24 / −18 %; `final 0, history 0` |
| `v2.1` | 1.1 | Model v2.1 (document 08) | 52.2 s | 186.9 s | 62.2 s | −8 / −5 / 0 %; differences are the F1–F10 fixes |
| `v2.1-engB` | B | The same model v2.1 on the new engine | 43.0 s | 143.5 s | 9.9 s | −18 / −23 / −84 %; `final 0, history 0` |
| `v2.2` | B | Freezing of the creatinine windows `scrFrozen` (72 h) | 42.9 s | 140.1 s | 7.9 s | 0 / −2 / −20 % against `v2.1-engB`; differences are only the `scrFrozen` events |
| `v2.3` | B | `MinBy`/`MaxBy`, `Union(a, b, c)`, `Median`, path through an empty link (document 10) | 43.2 s | 142.0 s | 7.8 s | ≈ 0; the only difference is `baselinePreAdmission` (median instead of mean) |
| `v2.4` | B | Freezing of the creatinine windows `scrFrozen` removed | 42.8 s | 138.1 s | 10.0 s | −1 / −3 / +28 %; `history 0`, only the `scrFrozen` events are gone |
| `v2.4-engC` | C₁₋₂ | The same model v2.4; package C branch, stages 1–2 (`c25b94d5`, not merged): cascade in dependency order | 36.0 s | 112.2 s | 9.1 s | −16 / −19 / −8 %; events −7.5 %; the `missing`/`assessment` drafts are gone, new values 0; `final` 1 — the `recRepeatScr` fix (document 10) |
| `v2.4-engC5` | C₁₋₅ | The same model v2.4; package C branch, stages 1–5 (`9f6e68c5`, not merged): write transaction | 72.2 s | 222.3 s | 21.7 s | ×2.0 / ×2.0 / ×2.4 against `v2.4-engC`; the same inferences (`final 0, history 0`); 58 % of the time is the admission phase (document 10) |
| `v2.4-engC7` | C₁₋₇ | The same model v2.4; package C branch, stages 1–7 (`4ba05852`, not merged): + transaction queue | 72.4 s | 225.9 s | 21.4 s | ≈ 0 against `v2.4-engC5`; `final 0, history 0` |
| `v2.4-engC438` | C+438 | The same model v2.4; T-438: admission without recomputation, single-line package without preflight (`ddfb9411`) | 35.9 s | 100.3 s | 11.1 s | ×0.50 / ×0.44 / ×0.52 against `v2.4-engC7`; against `v2.4-engC` 0 / −11 / +22 %; `final 0, history 0`, new values 0 |
| `v2.5` | C+438 | Model v2.5: case onset is the minimum per series (`onsetScrObservation`, `onsetUoObservation`) | 33.0 s | 86.7 s | 10.2 s | −8 / −14 / −8 % against `v2.4-engC438`; `history 0`, new events only for the two new relations |
| `v2.5-eng435` | +435 | The same model v2.5; T-435: `Sum($(…).value)` windows are woken only by a write of a candidate | 20.6 s | 48.9 s | 5.5 s | ×0.63 / ×0.56 / ×0.54 against `v2.5`; `final 0, history 0`, new values 0 |
| `v2.5-eng7ebc` | `7ebc63a9` | The same model v2.5; engine `main` of 19 November: T-435 merged, D-186…D-189 | 20.3 s | 49.2 s | 5.5 s | ≈ 0 against `v2.5-eng435`; `final 0, history 0`, the same number of model events (by fingerprint) |

**Correction to the conclusion of 6 November.** At first `v2.2` was compared with `v2.1` on the old engine, and the speed-up of −17 / −23 / −87 % was attributed to freezing. But `v2.2` was already running on a new build, made at 07:04 UTC. A clean comparison on the same engine: almost all of the gain comes from package B, the pruning of window subscribers. Freezing on top of it adds 0 / −2 / −20 %.

## Where the time goes

**v2.1, engine 1.1, `mimic-long`.** 89 % of the time was taken by four creatinine window properties (`baselineObservation`, `priorMinObservation`, `n48h`, `n7d`): each was computed 38 340 times for 80 creatinine values. Engine package B removed this: window queries that read only the candidate's filters (`Count`, `First(OrderBy(…, $It.value))`) are no longer woken by writes that do not concern them. Freezing `scrFrozen` (v2.2) on top of this gave another −20 % on the long admission, at the cost that a late result arriving after 72 h did not revise the window. In v2.4 it was removed (probe `probe/scrfreeze-late.cjs`).

**v2.2, engine B, P0154 (the heaviest in `train-s`, 51 s).** 79 % of the time is taken by `uo6h`, `uo12h`, `uo24h`: 625 738 calls each for 265 hours of urine output. All hours are frozen, a call costs 25 µs on average, so these are almost only condition checks. The urine output windows are written as `Sum($(…).value)`, and engine B does not prune such a query, because the result is read outside the filter. This is T-435 in document 10. Another 15 % is the case's `onsetObservation` (4041 calls of 1.8 ms each).

**v2.4, engine C+438, P0154 (35.5 s).** Time by property (a wrapper around `performPossibleSetValue`): `uo6h` / `uo12h` / `uo24h` — 18.7 s (53 %), 285 thousand calls each: half as many as on engine B, because admission no longer recomputes. `onsetObservation` — 5.3 s (15 %, 2620 calls of 2 ms each). Everything else is under 1.5 s together. The write transaction itself is no longer noticeable.

**v2.5, engine C+438, P0154 (31.9 s in the measurement).** Case onset is split by series: `onsetObservation` fell from 5.3 s (2620 calls) to fractions of a second, the urine output series is 0.6 s (361 calls). What remains is the urine output windows — more than half of the time.

**v2.5, engine +435, P0154 (16.2 s).** Model property computations — 4.3 s (27 %): urine output windows 2.9 s at 857–930 calls instead of 285 thousand, `weightKg` 0.2 s at 43 thousand calls. The rest is the engine (CPU profile, shares overlap): creating the admission environment with copying of subscriptions (`_createAdmissionEnvironment`, `forkSubscriptionsFromChain`) — 29 % / 24 %, checking the candidate's filters when pruning wake-ups (`filterScopedWakeUps`) — 25 %.

Candidates for the next experiment:

1. ~~**Engine, T-435**~~ — done (`v2.5-eng435`). The next engine reserves: copying subscriptions into the admission environment (item 3 of T-438, postponed; now ≈24 % of the P0154 time) and the cost of the candidate check during pruning (≈25 %).
2. ~~**Model:** `onsetObservation`~~ — done in v2.5 by splitting the series; the condition "only for an open case" gave no gain on top of that.
