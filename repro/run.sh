#!/bin/sh
# PoC reproduction kit (document 17, Ph7): from raw data to claim numbers.
#
#   sh repro/run.sh [--quick] [stage …]
#
# Stages in order: env data validate replay cf slice ref check summary. Without stages — all.
# --quick — without the MIMIC demo oracle run and the K4 slices (about 25 min instead of 2–3 h); K3, K4, K5 numbers are then empty.
#
# Environment (by default looked up in the project root and above — so it is also found from .claude/worktrees/):
#   MIMIC_DEMO  directory data/mimic-iv-demo with mimic-iv-clinical-database-demo-2.2/ (PhysioNet, open access)
#   PY_GEN      generator python (numpy, pandas):              generator/.venv/bin/python
#   PY_REF      reference python (pandas):                     reference/.venv/bin/python
#   PY_MIMIC    mimic-code reference python (duckdb, pandas):  reference/mimic_code/.venv/bin/python
#   BOLDSEA_ROOT  boldsea.loc engine with a build (default next to the project; replayer/boldsea-root.cjs)
#   JOBS        replayer processes, default 6
#   REPRO_OUT   results directory, default out/repro
# Output: $REPRO_OUT/summary.md — claim numbers against repro/expected.json; logs/ — output of each step.
set -eu
# body in a group { …; exit; }: sh reads the whole file before running, so editing the script during a run does not break it
{
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
O=${REPRO_OUT:-out/repro}
J=${JOBS:-6}
QUICK=0
STAGES=""
for a in "$@"; do
  case "$a" in
    --quick) QUICK=1 ;;
    *) STAGES="$STAGES $a" ;;
  esac
done
[ -n "$STAGES" ] || STAGES="env data validate replay cf slice ref check summary"

find_up() { d=$ROOT; while [ "$d" != "/" ]; do [ -e "$d/$1" ] && { echo "$d/$1"; return 0; }; d=$(dirname "$d"); done; echo ""; }
DATA=${MIMIC_DEMO:-$(find_up data/mimic-iv-demo)}
RAW=$DATA/mimic-iv-clinical-database-demo-2.2
PY_GEN=${PY_GEN:-$(find_up generator/.venv/bin/python)}
PY_REF=${PY_REF:-$(find_up reference/.venv/bin/python)}
PY_MIMIC=${PY_MIMIC:-$(find_up reference/mimic_code/.venv/bin/python)}
G=$O/gen
S=$O/data/stream-v3/stream.jsonl
W="--with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl --with model/sa-aki.bsl --with model/sa-aki-init.bsl"
R="node replayer/replay.cjs --jobs $J"
# sepsis counterfactual of document 15 (K3, K5): 10 admissions chosen in R4
CF_SEPSIS=M20790339,M22589518,M22675517,M22942076,M24698912,M25826145,M26158160,M27417763,M27984218,M28861356
mkdir -p "$O/logs"
LOG=$O/logs

has() { case " $STAGES " in *" $1 "*) return 0 ;; esac; return 1; }
# step: name, command; output to logs/<name>.txt, exit code to logs/<name>.exit, time to logs/<name>.sec
step() {
  name=$1; shift
  t0=$(date +%s)
  echo "→ $name"
  set +e
  "$@" > "$LOG/$name.txt" 2>&1
  rc=$?
  set -e
  echo "$rc" > "$LOG/$name.exit"
  echo $(( $(date +%s) - t0 )) > "$LOG/$name.sec"
  [ "$rc" = 0 ] || echo "  код выхода $rc (см. $LOG/$name.txt)"
}
need() { [ -n "$1" ] && [ -e "$1" ] || { echo "нет $2: задайте $3" >&2; exit 2; }; }

# Paths in env.txt: relative to the project root, or ~ for the home directory
rel() { case "$1" in "$ROOT"/*) echo "${1#"$ROOT"/}";; "$HOME"/*) echo "~${1#"$HOME"}";; *) echo "$1";; esac; }
if has env; then
  {
    echo "project $(git rev-parse --short HEAD)$([ -z "$(git status --porcelain -- model replayer eval reference adapter generator bench repro)" ] || echo ' (есть незакоммиченные правки)')"
    echo "engine $(cd "$(node -e "console.log(require('./replayer/boldsea-root.cjs').boldseaRoot(process.cwd()))")" && git rev-parse --short HEAD)"
    echo "node $(node --version)"
    for p in "$PY_GEN" "$PY_REF" "$PY_MIMIC"; do [ -n "$p" ] && echo "python $(rel "$p") $($p --version 2>&1)"; done
    echo "data $(rel "$DATA")"
    for f in model/*.bsl; do echo "model $f $(shasum -a 256 "$f" | cut -c1-16)"; done
  } > "$O/env.txt"
  cat "$O/env.txt"
fi

if has data; then
  need "$RAW" "MIMIC-IV demo 2.2" MIMIC_DEMO
  need "$PY_GEN" "python генератора" PY_GEN
  step data-generator "$PY_GEN" -m generator --seed 1 --out "$G"
  step data-adapter python3 -I adapter/mimic_demo.py --scope all --src "$RAW" --out "$O/data/stream-v3"
  node -e "
    const fs=require('fs');
    const v=JSON.parse(fs.readFileSync('$G/counterfactual_variants.json','utf8'));
    const base=new Set((v.variants||v).map(x=>x.basePatient));
    const out=fs.readFileSync('$G/stream_test.jsonl','utf8').split('\n').filter(l=>l.trim()&&base.has(JSON.parse(l).patient));
    fs.writeFileSync('$O/cf-base.jsonl',out.join('\n')+'\n');"
  ( cd "$O" && shasum -a 256 gen/stream_train.jsonl gen/stream_test.jsonl gen/counterfactual.jsonl data/stream-v3/stream.jsonl cf-base.jsonl ) > "$LOG/data-sha.txt"
fi

if has validate; then
  step validate-aki node model/validate.cjs
  step validate-all node model/validate.cjs --model model/sa-aki.bsl --init model/sa-aki-init.bsl --with model/aki-course.bsl --with model/aki-init.bsl --with model/sepsis-records.bsl --with model/sepsis.bsl --with model/sepsis-init.bsl
fi

if has replay; then
  step replay-train $R --stream "$G/stream_train.jsonl" --label repro-train --out "$O/train"
  step replay-train-oracle $R --stream "$G/stream_train.jsonl" --oracle --label repro-train-oracle --out "$O/train-oracle"
  step replay-cf-base $R --stream "$O/cf-base.jsonl" --label repro-cf-base --out "$O/cf-base"
  step replay-cf-var $R --stream "$G/counterfactual.jsonl" --label repro-cf-var --out "$O/cf-var"
  step replay-mimic $R --stream "$S" $W --label repro-mimic --out "$O/mimic"
  [ "$QUICK" = 1 ] || step replay-mimic-oracle $R --stream "$S" $W --oracle --label repro-mimic-oracle --out "$O/mimic-oracle"
fi

if has cf; then
  step cf-sepsis-make node eval/sepsis-variants.cjs make "$O/mimic" "$S" "$O/cf-sepsis" --only $CF_SEPSIS --max-ms 1e12
  node -e "
    const fs=require('fs');const v=JSON.parse(fs.readFileSync('$O/cf-sepsis/variants.json','utf8'));
    const keep=v.variants.filter(x=>x.kind!=='delay_onset_pair');const tags=new Set(keep.map(x=>x.variant));
    fs.writeFileSync('$O/cf-sepsis/variants.json',JSON.stringify({variants:keep},null,1));
    const s=fs.readFileSync('$O/cf-sepsis/stream.jsonl','utf8').split('\n').filter(l=>l.trim()&&tags.has(JSON.parse(l).patient));
    fs.writeFileSync('$O/cf-sepsis/stream.jsonl',s.join('\n')+'\n');"
  step replay-cf-sepsis $R --stream "$O/cf-sepsis/stream.jsonl" $W --label repro-cf-sepsis --out "$O/cf-sepsis-run"
  ALL=$(node -e "const {exportsIn,load}=require('./eval/lib.cjs');console.log(exportsIn('$O/mimic').map(load).filter(g=>g.of('SepsisCase').length).map(g=>g.patient).join(','))")
  step cf-pair-make node eval/sepsis-variants.cjs make "$O/mimic" "$S" "$O/cf-pair" --only "$ALL" --max-ms 1e12
  node -e "
    const fs=require('fs');const v=JSON.parse(fs.readFileSync('$O/cf-pair/variants.json','utf8'));
    const keep=v.variants.filter(x=>x.kind==='delay_onset_pair');const tags=new Set(keep.map(x=>x.variant));
    fs.writeFileSync('$O/cf-pair/variants.json',JSON.stringify({variants:keep},null,1));
    const s=fs.readFileSync('$O/cf-pair/stream.jsonl','utf8').split('\n').filter(l=>l.trim()&&tags.has(JSON.parse(l).patient));
    fs.writeFileSync('$O/cf-pair/stream.jsonl',s.join('\n')+'\n');"
  step replay-cf-pair $R --stream "$O/cf-pair/stream.jsonl" $W --label repro-cf-pair --out "$O/cf-pair-run"
fi

if has slice && [ "$QUICK" = 0 ]; then
  P20=$(node -e "console.log([...new Set(require('./repro/inputs/k4-cuts.json').map(c=>c.patient))].join(','))")
  step replay-k4-full $R --stream "$S" $W --patients "$P20" --label repro-k4-full --out "$O/k4-full"
  step replay-k4-cut $R --stream "$S" $W --cuts repro/inputs/k4-cuts.json --label repro-k4-cut --out "$O/k4-cut"
fi

if has ref; then
  need "$PY_REF" "python эталонов" PY_REF
  need "$PY_MIMIC" "python эталона mimic-code" PY_MIMIC
  step ref-aki-train "$PY_REF" -m reference --stream "$G/stream_train.jsonl" --variant prospective --policy min7d --out "$O/ref-train"
  step ref-mimic-build "$PY_MIMIC" reference/mimic_code/build.py --db "$O/mimic_demo.duckdb" --out "$O/mimic-code"
  step ref-mimic-records "$PY_MIMIC" reference/mimic_code/records.py --db "$O/mimic_demo.duckdb" --stream "$S" --index "$O/data/stream-v3/index.csv" --out "$O/mimic-code"
  step ref-sepsis "$PY_REF" -m reference.sepsis --stream "$S" --out "$O/ref-sepsis"
  step ref-bitemporal "$PY_REF" -m reference.sepsis.bitemporal --stream "$S" --out "$O/ref-bitemporal" --check --base "$O/ref-sepsis"
fi

if has check; then
  F=repro/fingerprint.json
  SETS="train=$O/train train-oracle=$O/train-oracle cf-base=$O/cf-base cf-var=$O/cf-var mimic-demo=$O/mimic cf-sepsis=$O/cf-sepsis-run cf-pair=$O/cf-pair-run"
  [ "$QUICK" = 1 ] || SETS="$SETS mimic-demo-oracle=$O/mimic-oracle"
  [ -e "$F" ] && step fingerprint node bench/fingerprint.cjs check "$F" $SETS
  # stage 1 (document 12): train and synthetic counterfactual
  step z1-z8-structure-train node eval/structure.cjs "$O/train" --json "$O/structure-train.json"
  step z5-unknown node eval/unknown.cjs "$O/train" "$G/stream_train.jsonl"
  step z6-counterfactual node eval/counterfactual.cjs "$O/cf-base" "$O/cf-var" "$G/counterfactual_variants.json"
  step z7-timescales-train node eval/timescales.cjs "$O/train" "$O/train-oracle"
  step z9-reference node eval/reference.cjs "$O/train" "$O/ref-train"
  # stage 2 (document 15) and Ph2, Ph9, Ph10: MIMIC demo
  step k1-k2-plural node eval/plural.cjs "$O/mimic" --json "$O/plural.json"
  step k6-k7-f10-unknown node eval/sepsis-unknown.cjs "$O/mimic" --base "$O/ref-sepsis" --json "$O/sepsis-unknown.json"
  step k8-reference node eval/sepsis-reference.cjs "$O/mimic" --base "$O/ref-sepsis" --mimic "$O/mimic-code" --json "$O/sepsis-reference.json"
  step k9-structure-aki node eval/structure.cjs "$O/mimic" --profile eval/profiles/aki.cjs --json "$O/structure-mimic-aki.json"
  step k9-structure-sepsis node eval/structure.cjs "$O/mimic" --profile eval/profiles/sepsis.cjs --json "$O/structure-mimic-sepsis.json"
  step k3-k5-variants node eval/sepsis-variants.cjs report "$O/mimic" "$O/cf-sepsis-run" "$O/cf-sepsis/variants.json" --json "$O/sepsis-variants.json"
  step f9-sa-aki node eval/sa-aki.cjs "$O/mimic" --json "$O/sa-aki.json"
  step f9-sa-aki-cf node eval/sa-aki.cjs "$O/cf-pair-run" --json "$O/sa-aki-cf.json"
  if [ "$QUICK" = 0 ]; then
    step k3-timescales-aki node eval/timescales.cjs "$O/mimic" "$O/mimic-oracle"
    step k3-timescales-sepsis node eval/timescales.cjs "$O/mimic" "$O/mimic-oracle" --profile eval/profiles/sepsis.cjs
    step k5-delay node eval/sepsis-delay.cjs "$O/mimic" "$O/mimic-oracle" --json "$O/sepsis-delay.json"
    step k4-slice node eval/slice.cjs check "$O/k4-full" "$O/k4-cut" repro/inputs/k4-cuts.json --json "$O/slice.json"
  fi
fi

if has summary; then
  node repro/summary.cjs "$O" repro/expected.json > "$O/summary.md" || true
  cat "$O/summary.md"
fi
exit 0
}
