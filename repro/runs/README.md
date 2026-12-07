# Run summaries of the reproduction package

*Translated from the Russian original, which is not published in this repository.*

This directory keeps copies of `summary.md` and `env.txt` from the runs of `sh repro/run.sh` that the documents refer to. The working output of a run (`out/repro/`) is not in git.

| Directory | Run | Project | Engine | Models | Result |
| --- | --- | --- | --- | --- | --- |
| `2026-11-27-e458e26` | 27 November 2026, 13:11–13:33, all stages, working copy `.claude/worktrees/project-status-analysis-2b2d7f` | `e458e26` | `dist` build from `0efd484c`, HEAD `6aa27d0b` (fields `engineCommit` / `engineHead`, T6) | AKI v2.14, sepsis v1.5, SA-AKI v1.1 (the hashes in `env.txt` match `main`) | 54 rows ✓, no discrepancies |
| `2026-11-28-ff866f3` | 28 November 2026, 14:22–14:45, all stages, working copy `.claude/worktrees/project-status-analysis-2b2d7f`, output `out/repro-v215c/` | `bcab664` with uncommitted edits that went into `ff866f3` (the hashes of all seven models in `env.txt` match `ff866f3`) | `dist` build from `0efd484c`, HEAD `6aa27d0b` | AKI v2.15, sepsis v1.5, SA-AKI v1.1 | 53 rows ✓, no discrepancies with the expected values¹ |

¹ The row «отпечаток: final разошёлся у пациентов» ("fingerprint: final differs for patients") is «не считалось» ("not computed"). The `fingerprint` step compared against the fingerprint of an intermediate revision of AKI v2.15 (model `56dfe568866f10c3`, the `out/repro/` run of the same day, 11:23–11:45) and returned code 1. Cause: `final` differed only in the new properties `ckdSign` and `scrBeforeAdmission`; history with the same final — 0 patients and 0 properties (`logs/fingerprint.txt` of the run). After the run, the fingerprint and `expected.json` were re-captured in `ff866f3`. The check against the new fingerprint is due at the next run.
Intermediate runs of the same day (`out/repro/`, `out/repro-v215b/`) are on other revisions of `aki-course.bsl` and are not in this table.
