"""Run the stream through the replayer as a black box — only for format rejections.

Looks at the exit code and the rejections / futureViolations fields in manifest.json. Stages and cases are not read.

    python generator/check_replay.py generator/out/stream_train.jsonl [--out /tmp/gen-check] [--jobs 8]
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path


def count(obj, key):
    """Sum of the values of key in manifest at any depth (a number or a list length)."""
    n = 0
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == key:
                n += v if isinstance(v, (int, float)) else len(v) if isinstance(v, (list, dict)) else 0
            else:
                n += count(v, key)
    elif isinstance(obj, list):
        n += sum(count(x, key) for x in obj)
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("stream")
    ap.add_argument("--out", default="/tmp/gen-check")
    ap.add_argument("--jobs", default="8")
    a = ap.parse_args()
    p = subprocess.run(["node", "replayer/replay.cjs", "--stream", a.stream, "--out", a.out, "--jobs", a.jobs],
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    man = json.loads((Path(a.out) / "manifest.json").read_text())
    rej, fut = count(man, "rejections"), count(man, "futureViolations")
    print(json.dumps({"stream": a.stream, "exitCode": p.returncode, "rejections": rej, "futureViolations": fut}))
    if p.returncode != 0 and p.stderr:
        print(p.stderr[-2000:], file=sys.stderr)
    sys.exit(0 if p.returncode == 0 and rej == 0 and fut == 0 else 1)


if __name__ == "__main__":
    main()
