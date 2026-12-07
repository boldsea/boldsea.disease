-- Source: MIT-LCP/mimic-code @ 303d26c623 (v3.0.1-242-g303d26c, 2026-09-01), mimic-iv/concepts_duckdb/medication/epinephrine.sql
-- DuckDB dialect generated upstream by sqlglot; copied verbatim except this header.
-- THIS SCRIPT IS AUTOMATICALLY GENERATED. DO NOT EDIT IT DIRECTLY.
DROP TABLE IF EXISTS mimiciv_derived.epinephrine; CREATE TABLE mimiciv_derived.epinephrine AS
SELECT
  stay_id,
  linkorderid,
  rate AS vaso_rate,
  amount AS vaso_amount,
  starttime,
  endtime
FROM mimiciv_icu.inputevents
WHERE
  itemid = 221289