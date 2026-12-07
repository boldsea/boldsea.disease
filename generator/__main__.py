"""CLI: python -m generator --seed 1 --out generator/out [--review generator/review]"""
import argparse
import json
from pathlib import Path

from .output import build_cohort, write_all


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m generator", description="Synthetic admissions for the \"AKI Course\" PoC")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", type=Path, default=Path("generator/out"))
    ap.add_argument("--review", type=Path, default=None, help="folder for the review of 10 trajectories (not built by default)")
    a = ap.parse_args(argv)
    hosps, s_cf = build_cohort(a.seed)
    counts = write_all(hosps, s_cf, a.out)
    if a.review:
        from .review import write_review
        counts["review"] = write_review(hosps, a.review, a.out / "truth")
    print(json.dumps(counts, ensure_ascii=False))


if __name__ == "__main__":
    main()
