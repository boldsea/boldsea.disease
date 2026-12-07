"""CLI: python -m reference --stream x.jsonl --variant prospective --policy min7d --out out/"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import prospective, retrospective
from .run import run_all, tables, write_tables
from .stream import load_stream


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m reference",
                                 description="Reference AKI staging by KDIGO 2012")
    ap.add_argument("--stream", required=True, help="canonical JSONL stream")
    ap.add_argument("--variant", choices=["prospective", "retrospective"], default="prospective")
    ap.add_argument("--policy", default="min7d",
                    help=f"baseline: prospective {prospective.POLICIES}, "
                         f"retrospective {retrospective.POLICIES}")
    ap.add_argument("--hold-hours", type=float, default=48,
                    help="hours without deviations needed for episode end (48)")
    ap.add_argument("--anuria-ml", type=float, default=0.0,
                    help="anuria: urine output sum over 12 h ≤ threshold, mL (0 — exactly zero; 25 — variant)")
    ap.add_argument("--patients", default="", help="only these patients, comma-separated")
    ap.add_argument("--out", required=True, help="folder for CSV")
    a = ap.parse_args(argv)

    allowed = (prospective if a.variant == "prospective" else retrospective).POLICIES
    if a.policy not in allowed:
        ap.error(f"for variant {a.variant} the policy must be one of {allowed}")

    patients = load_stream(a.stream)
    if a.patients:
        keep = set(a.patients.split(","))
        patients = {k: v for k, v in patients.items() if k in keep}
    results = run_all(patients, variant=a.variant, policy=a.policy, hold_hours=a.hold_hours,
                      anuria_ml12=a.anuria_ml)
    dfs = tables(results)
    write_tables(dfs, a.out)
    meta = {"stream": str(a.stream), "variant": a.variant, "policy": a.policy,
            "holdHours": a.hold_hours, "anuriaMl12": a.anuria_ml, "patients": len(results),
            "episodes": int(len(dfs["episodes"]))}
    Path(a.out, "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2))
    print(json.dumps(meta, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
