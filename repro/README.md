# PoC reproduction package (Ph7)

*Translated from the Russian original, which is not published in this repository.*

One script from raw data to the numbers of the claims (document 17, Ph7; the claims are documents 12, 15, 16). A clean working copy plus MIMIC-IV demo give all the numbers of the summary. Every number is checked against the expected value.

```bash
sh repro/run.sh
```

The script is faster if K3, K4, K5 are not needed. With `--quick` it skips the oracle run of MIMIC demo and the K4 views:

```bash
sh repro/run.sh --quick
```

Individual stages are listed separated by spaces, for example:

```bash
sh repro/run.sh check summary
```

The result is `out/repro/summary.md`: a table "claim — number — expected — ✓ / ✗" and the exit codes of the steps. The output of each step is in `out/repro/logs/<step>.txt`.

## Requirements

| What | Version it was checked on | Where from |
| --- | --- | --- |
| Node.js | 18.20 | — |
| Engine `boldsea.loc` with package builds | `97b18a5b` (T-490–T-492), built 26 November 2026; repeated on 26 November on `6aa27d0b` with the same result (document 22) | next to the project or `BOLDSEA_ROOT` (`replayer/boldsea-root.cjs`) |
| MIMIC-IV Clinical Database Demo 2.2 | — | PhysioNet, open access; directory `data/mimic-iv-demo/mimic-iv-clinical-database-demo-2.2/` of the project or an ancestor, otherwise `MIMIC_DEMO` |
| Python 3.9 + numpy, pandas — generator | numpy 2.0.2, pandas 2.3.3 | `generator/.venv`, `PY_GEN` |
| Python 3.12 + pandas — reference implementations | pandas 3.1.1 | `reference/.venv`, `PY_REF` |
| Python 3.12 + duckdb, pandas — mimic-code reference implementation | duckdb 2.0.0, pandas 3.1.1 | `reference/mimic_code/.venv`, `PY_MIMIC` |
| Python 3 without packages — adapter | 3.9 | system `python3` |

The Python environments are looked up in the project root and above, so they are also found from `.claude/worktrees/`. How to create them: the READMEs of the generator, the reference implementations and mimic-code. `JOBS` is the number of replayer processes (default 6), `REPRO_OUT` is the results directory (default `out/repro`).

## Stages

| Stage | What it does | Time, 6 processes |
| --- | --- | --- |
| `env` | Project and engine commits, versions, model hashes → `env.txt` | — |
| `data` | Generator (`--seed 1`): train, test, counterfactuals. Adapter: MIMIC demo stream v3 from the raw CSV files. Source histories of the counterfactuals. Hashes are in `logs/data-sha.txt` and are checked in the summary | ≈ 10 s |
| `validate` | Validator: AKI model; AKI + sepsis + SA-AKI | ≈ 2 s |
| `replay` | Runs: train, train oracle, synthetic counterfactuals (30 source, 48 variants), MIMIC demo with three models, MIMIC oracle | ≈ 13 min: MIMIC 4.5, MIMIC oracle 4.4, train 1.7, train oracle 1.5, counterfactuals 0.9 |
| `cf` | Sepsis counterfactuals: 10 R4 admissions (K3, K5) and `delay_onset_pair` for all sepsis cases (Ph9) | ≈ 3 min, of which `delay_onset_pair` is 2.6 |
| `slice` | K4: 20 admissions in full and 200 cuts (`repro/inputs/k4-cuts.json` is the R4 sample) | ≈ 2 min |
| `ref` | AKI reference implementation on train (Z9), mimic-code in DuckDB and the record cross-check, sepsis baseline implementation, bitemporal table with the check (Ph2) | ≈ 2 min |
| `check` | Fingerprint against `repro/fingerprint.json` and all claim checks | ≈ 1.5 min |
| `summary` | `summary.md` from `repro/expected.json` | — |

Times are from the full run of 26 November 2026 (engine `97b18a5b` with T-490–T-492, replayer with a shared queue, AKI v2.13): the whole package takes about 21 min with 6 processes; before that, on 23 November, about 2 h. Time is shown in the summary but not checked. Analysis: document 21, Sec. 9.

## What is checked

- **Data.** The generator is deterministic by seed, the adapter by the raw CSV files. The stream hashes must match those on which all runs were done (`expected.json`, section `sha`).
- **Inferences.** The fingerprint of the exports (`bench/fingerprint.cjs`, document 13, D2): the final state and the history of values by patient and property for all sets. A discrepancy shows which patients and properties; details: `bench/compare.cjs` on the exports.
- **Claim numbers.** About 50 numbers from the output of the `eval/` checks — Z1–Z10, K1–K9, Ph2, Ph6, Ph9, Ph10 — against `expected.json`.

`fingerprint.json` was re-captured from the full run of 1 December 2026 after the comments and rule-source texts in the models were translated to English: only the model hashes changed, the final state and the history matched in all eight sets, and `expected.json` did not change. Before that, `fingerprint.json` and `expected.json` were re-captured from the full run of 28 November 2026 on AKI v2.15 (the imputed baseline and the CKD sign are computed in the model, document 21, section 10; the fingerprint was re-captured once more after splitting `ckdSign` and `scrBeforeAdmission`, section 10.1): against the previous snapshot only the new patient properties and the diagnosis records changed, and four lines of `expected.json` (`RuleSource` 57 → 58, counterfactual 852 → 874 twice, F2 moments 22,621 → 22,656). The previous snapshot was taken from the full run of 26 November 2026 on AKI v2.14, sepsis v1.5, SA-AKI v1.1 (engine: `dist` build from `0efd484c`, `boldsea.loc` HEAD `6aa27d0b`; in the fingerprint, `engineCommit` was corrected from HEAD to the build commit, document 22, T6) after the fixes from the run with permutation (document 21, Sec. 4): compared with the previous snapshot, only `cultureBefore` and `pairCulture` of two `cf-pair` variants differed, and in `expected.json` one Ph9 row (9 → 12, `Cause` completeness). The previous snapshot was from a full run on the same day: AKI v2.13, sepsis v1.4, SA-AKI v1, engine `dist` build from `97b18a5b`. In the fingerprint, most sets have `0efd484c` recorded: the replayer writes the engine HEAD, and frontend changes (T-494) were added to it in the middle of the run without rebuilding `dist`. Compared with the earlier reference (23 November, AKI v2.10, engine `665742ef`), the fingerprint differed only in new properties, in birth packages (Ye4) and in recommendations of resolved cases ([O2]); with the same final state, the history matched everywhere. Three rows of `expected.json` were rewritten: class 2 of the Z4 log 2847 → 0 (search statuses, document 21, item 3.1), counterfactuals: differences 821 → 852, traceable 792 → 852 (the new property `baselineSearch` and the end act). Analysis: document 21, Sec. 7. The expected numbers are rewritten by the command:

```bash
node repro/summary.cjs out/repro repro/expected.json --write-expected
```

The fingerprint is rewritten by `bench/fingerprint.cjs make`. They should be rewritten only after analysing what changed and why.

## Limitations

- Time is not reproduced: it depends on the machine and the load.
- Byte-for-byte agreement of the data was checked on the package versions in the table. With a different numpy, the generator may give a different stream, and then all train numbers will differ.
- The same engine is needed. The replayer writes into the `meta` of each export the commit from which `dist` was built (`engineCommit`), the engine HEAD (`engineHead`) and the build time, and refuses to run on a stale build (`replayer/README.md`).
- Clinical validation is not part of the package (Ph8).
