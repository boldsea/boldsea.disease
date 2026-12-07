#!/bin/sh
# Demonstration materials for R6 (document 19). Run from the root: sh demo/make.sh
# Requires: a run of AKI v2.9 + sepsis v1.2 in out/r8/v29 and the counterfactual out/r8/cf-run29 (document 19, Sec. 4).
set -e
R=out/r8/v29
O=out/r6/demo
mkdir -p $O
C="node eval/chain.cjs"

# 1. One record — two models (K2)
$C $R/M22987108.json scr-M22987108-95898 --uses 1 --width 3          > $O/1-uses-creatinine.txt
$C $R/M22987108.json scr-M22987108-95898 stageScr --depth 1          > $O/1-chain-stageScr.txt
$C $R/M22987108.json abx-M22987108-1 sofaRenal --depth 2 --width 2            > $O/1-chain-sofaRenal.txt
# one prescription (prescriptions row 51514358) — an antibiotic record for sepsis and a nephrotoxin for AKI
{ $C $R/M22987108.json abx-M22987108-1 --uses 1 --width 3; $C $R/M22987108.json ntx-M22987108-1 --uses 1 --at 2146-06-23T06:00:00Z; } > $O/1-uses-prescription.txt
$C $R/M22987108.json "AKI M22987108 N1" '$birth' --depth 3 --width 3 > $O/1-chain-aki-birth.txt

# 2. Confirmation by the future (K3, K5): antibiotic 04:00, culture 12:00
$C $R/M22081550.json "SEPSIS M22081550" sepsisOnsetAt sepsisOnsetAt.sepsisRecognitionDelay --depth 3 > $O/2-chain-onset.txt
$C $R/M22081550.json "SEPSIS M22081550" '$birth' --depth 3 --width 4 > $O/2-chain-birth.txt
$C out/r8/cf-run29/M22081550~cf1.json "SEPSIS M22081550~cf1" sepsisOnsetAt --depth 3 > $O/2-cf-remove-culture.txt

# 3. Slice "known by t" (K4)
for t in 2186-11-13T11:42:00Z 2186-11-13T12:00:00Z 2186-11-13T20:00:00Z 2186-11-14T00:00:00Z; do
  echo "=== к $t"
  $C $R/M22081550.json abx-M22081550-1 suspicionAt sepsisStatus sofaDelta --depth 0 --at $t
done > $O/3-slices.txt

# 4. "unknown" ≠ "no" (K6)
$C $R/M20973395.json abx-M20973395-1 sepsisStatus --depth 1 --width 8 > $O/4-chain-notAssessable.txt

# 5. Two hypotheses (K7)
$C $R/M22987108.json "SEPSIS M22987108" renalAlternative sepsisWithoutRenal --depth 3 > $O/5-chain-two-hypotheses.txt

# 6. Comparison with SQL on the same admissions (K8)
node eval/demo-compare.cjs $R M22987108 M22081550 M20973395 M20790339 > $O/6-compare.md

# machine-readable chain (for the stand, Aa2)
$C $R/M22987108.json "SEPSIS M22987108" sepsisWithoutRenal --depth 4 --json $O/5-chain.json > /dev/null
ls $O
