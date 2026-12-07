# Questions to the engine architect

*Translated from the Russian original, which is not published in this repository.*

*A letter to the architect of `boldsea.loc`: four open questions of the "AKI Course" PoC to the engine (Ye1b, Ye4, Ye5, Ye9): problem, minimal example, workaround in the model, options, question*

Revision 1 · 23 November 2026 · to [16-stage-2-results.md](16-stage-2-results.md) (Sec. 4: decision on Ye1 / Ye2, Sec. 5: engine debts), [13-stage-1-results-and-debts.md](13-stage-1-results-and-debts.md), [10-engine-changes-results.md](10-engine-changes-results.md), [18-project-analysis-and-poc-recommendations.md](18-project-analysis-and-poc-recommendations.md) · probes: `probe/architect.cjs` (Ye1b, Ye5), `probe/cycle.cjs` (Ye9)

---

## Context

The PoC tests the BSL architecture on a clinical course: the AKI (v2.10), sepsis (v1.3) and SA-AKI (v1) models in one engine, on MIMIC-IV demo (257 admissions) and synthetic data. Engine: `665742ef`. Everything done under packages T-434 A–C and E (`Let`) works and is in use. Below is what remains and needs a decision on the engine or language side. None of the questions blocks the PoC: for each there is a workaround or a reading rule in the model. But every workaround either gives incomplete grounds or rests on the author's discipline, and in the PoC the models are partly written by an LLM.

All examples are reproduced from the project root (the engine is looked for next to the project or via `BOLDSEA_ROOT`):

```
node probe/architect.cjs        # Ye1b, Ye5
node probe/cycle.cjs S2 S4      # Ye9
```

Each probe takes less than a second.

| No. | In short | What is needed from the architect |
| --- | --- | --- |
| Ye1b | An inference from absence that passed through an uncomputed intermediate property gets an empty `Cause` | A choice of option: transitive ⊥ reads in `Cause`, a separate field, or "no" |
| Ye4 | The header of a case born by a model rule is recorded under the stream actor (`feed`) | Keep D-159, or let the model declare the actor of its packages |
| Ye5 | Silent strict miss: a property is never computed, there is no diagnostic | A warnings channel and a rule (T-434.A1) |
| Ye9 | An inference that bounds its own grounds: validator, `Immutable` with deleted grounds, explicit revocation | Three questions: validator rule, engine mark, `Revoke` |

---

## Ye1b. Grounds of an inference from absence

### Problem

The inference "no" ("no ventilation at the time of the gas", "no baseline", "episode open") rests on what was searched for and not found. Contract D-068 writes into `Cause` the events whose values took part in the computation. If what was searched for is absent, there are no value events, and `Cause` is empty. Such an inference cannot be traced to records.

In the stage 2 results we asked to write into `Cause` the reads outside the candidates: window bounds, parameters, clock (document 16, Sec. 4). A probe on `665742ef` showed that **the engine already does this** if the query is in the same expression. The empty `Cause` arises elsewhere: the absence passes through an intermediate property that was not computed (⊥ is not materialised, D-182), and the expression reading it "does not find" that property, not the records.

### Minimal example

`probe/architect.cjs`, scenario Ye1b. Episode `E1` with `start`, parameter `S.w`, one record `r1`:

```bsl
Ep: Model: EpModel
: Attribute: n
:: SetValue: Count($($Model == "RecModel", t >= $.start, t <= $.start + @("S").w))
: Relation: first
:: SetValue: First($($Model == "RecModel", t >= $.start, t <= $.start + @("S").w))
: Attribute: hasFirst
:: SetValue: IsDefined($$.first)
```

| | `n` | `first` | `hasFirst` |
| --- | --- | --- | --- |
| `r1` in the window (t = 12, window 10…15) | 1, `Cause [r1.t, E1.start, S.w]` | `r1`, `Cause [r1.t, E1.start, S.w]` | 1, `Cause [E1.first]` |
| `r1` outside the window (t = 30) | 0, `Cause [E1.start, S.w]` | no event | 0, **`Cause []`** |

`n = 0` is traced honestly: "there are no records in the window from `start` of width `w`". `hasFirst = 0` is computed over the same window, but its `Cause` is empty.

**On the data.** M22081550, run of AKI v2.10 + sepsis v1.3 + SA-AKI v1:
- `ventilated = 0` on a blood gas: `Cause []`. Rule: `ventilationAtGas = First($(ИВЛ, patient == $.patient, startedAt <= $.observedAt, …))` (ИВЛ: mechanical ventilation), `ventilated = IsDefined($$.ventilationAtGas)` (`model/sepsis.bsl`): exactly the `first` / `hasFirst` scheme;
- `assessment = notAssessable`, `missing = baseline` on creatinine: `Cause []`. They read `$$.baseline` and `$$.ratio`, which were not computed because the windows under them are empty;
- `episodeStatus = open` on a case: `Cause []`. It reads `$$.resolvedAt`, which does not exist.

On MIMIC demo there are 2844 such events (class 2 of the traceability log, document 16, Sec. 2) for AKI and 291 for sepsis.

### What the model does now and what is wrong with it

- **Reading rule** (document 16, Sec. 4): an inference with an empty `Cause` is shown as "from absence: base + model rule + commit time". The chain export (`eval/chain.cjs`) does exactly this. The grounds are then reconstructed by the reader from the rule text, not by the engine. What exactly was not found is not in the chain.
- **The workaround of reading its own time** (`IsUndefined($$.observedAt) ? undefined : X`, `probe/journal/make.cjs`) covers 240 of the probe's 278 events, but gives false grounds: `Cause` gets the record itself, not what was searched for. We did not accept it.
- **The workaround of repeating the query** via `Let` (`ventilated = Count(&q) > 0` instead of `IsDefined($$.ventilationAtGas)`) gives honest grounds, as for `n`. But it works only where the intermediate property is a single query. Under the ⊥ of `missing` and `episodeStatus` there are chains of inferences (`baseline ← baselineMin7d ← 7-day window`; `resolvedAt ← recoveryFrom ← lastAbnormalAt ← …`). For grounds to appear, they would have to be expanded in every reading expression. The model would lose the layering for which the inferences are split across properties.

### Options

1. **Transitive ⊥ reads.** When an expression reads an empty slot of a derived property, `Cause` gets the reads of the last computation of that slot that gave ⊥ (for `hasFirst`: `E1.start`, `S.w`). This continues D-068: the ⊥ value took part in the computation, and its origin is those reads. The engine needs to remember the reads of the slot's last ⊥ computation (in memory; nothing is written to the graph, D-182 does not change). If the intermediate ⊥ itself rests on a ⊥, the reads are collected recursively down to events.
2. **A separate "what was absent" field.** The event gets a field, for example `absent: [<base>.<property>]`: the empty slots the expression read. `Cause` stays per D-068, and the chain leads to the rule of the empty slot. Cheaper than option 1, but requires a new event field (like the `Guard` discussed in Pp4).
3. **Do not change the engine.** The reading rule stays final, and the PoC method describes an inference from absence as traceable "to the rule, not to the records".

We lean towards option 1: it introduces no new concepts, and where the query is in the same expression, the engine already behaves this way.

### Question

Is option 1 acceptable as a refinement of D-068 ("the `Cause` of an expression that read an empty derived slot contains the reads of the computation that gave ⊥")? If not, which of options 2 and 3?

---

## Ye4. Actor of the case header

### Problem

A case (AKI, sepsis) is born by a model rule: a `DataType: BSL` property on a record produces an `Individual` package. Per D-159 the package is applied under the actor of the initiating session. The initiator is a stream record, so the case header and the properties from the package are recorded under `feed`. The decision to give birth is made by the model (all inferences before the package are under `engine`), yet in the graph the author of the clinical case is the data stream.

### Minimal example

`model/sepsis.bsl`, birth of a sepsis case on an antibiotic record:

```bsl
: Attribute: sepsisLabel
:: Condition: Count($($Base == "SepsisCase", patient == $.patient)) == 0
:: SetValue: $$.sepsisStatus == "met" ? Concat("SEPSIS ", @.patient.$Value) : undefined
: Attribute: openSepsis
:: Condition: IsDefined($$.sepsisLabel) && Count($($Base == "SepsisCase", $Value == $.sepsisLabel)) == 0
:: Attribute: error
:: SetValue:
    SepsisCase: Individual: $.sepsisLabel
    : Model: Model SepsisCase
    : patient: @.patient.$Value

SepsisCase: Model: Model SepsisCase
: Permission: dataFeed   # birth only via a package from the initiator
```

MIMIC demo, run of AKI v2.10 + sepsis v1.3 + SA-AKI v1: all 137 `AKICase` headers and all 87 `SepsisCase` headers have actor `feed`, and their `Cause` is the package event (`openCase` / `openSepsis`). Also under `feed`: `patient` from the package (224). The other 13 998 events on cases are under `engine`. Chain of M22081550 (document 19, scene 2):

```
SEPSIS M22081550: рождение (SepsisCase)  [feed; известно 12:00]
   └─ abx-M22081550-1.openSepsis           (пакет, создавший случай)
      └─ abx-M22081550-1.sepsisLabel
         └─ abx-M22081550-1.sepsisStatus = met
```

(Program output: «рождение» = birth; «известно 12:00» = known at 12:00; «пакет, создавший случай» = the package that created the case.)

### What the model does now and what is wrong with it

- The origin is visible through `Cause` (Pp5 minimum, D-184): header → package → status → records. This was enough for the demonstration; the `feed` actor is explained by a caption (document 19).
- **The birth gate is open to the stream.** For the package to pass, the case model declares `Permission: dataFeed`. By the meaning of the gate, any other package from `feed` passes it too, so a faulty adapter could create a case directly, bypassing the model rule (not checked by a probe). A gate by actor cannot restrict birth to "only by a model rule".
- **The author depends on which record fired last.** If birth is triggered by a clock tick, the author will be `clock` (document 05, Pp5). On demo all births come from records, but for a model where birth depends on the clock, the same inference would get different authors.
- The audit "who created the case" answers "the data stream", and a reading rule is needed on every screen that shows the author.

### Options

1. **Keep D-159.** The author is the initiator, the origin is through `Cause`. The reading rule is fixed in the specification: for an individual born by a `SetValue` package, the author is a technical field, and the decision is in `Cause`.
2. **A package actor declared in the model.** On the pattern of `: actor:` on `Agent` (D-159, the item on autonomous agents): the `DataType: BSL` property (or the model) declares `: actor: engine`, and the package is applied under it. The birth gate becomes `Permission: engine`, and `feed` no longer passes it. This is a partial replacement of D-159 only for packages from `SetValue`; commands and agents do not change.
3. **A gate by origin, not by actor.** The actor stays per D-159, but birth is allowed only by a package produced by the `SetValue` of the given model. This solves the gate problem without touching authorship.
4. **A listener agent with `: actor:`** (the T-381 path, with no new decision). Birth moves from the model to an agent, and per the T-437 plan system listeners run in the next wave, outside the domain transaction. The case would appear one wave later than the inference it rests on. We do not take this path for the PoC.

We lean towards option 2: it already exists in the language for agents and covers both authorship and the gate.

### Question

Do we keep D-159 for packages from `SetValue` (option 1), or introduce an actor declared in the model (2), or a gate by origin (3)? If 2: is `: actor: engine` on the BSL property enough, or must the actor be declared on the model?

---

## Ye5. Silent strict miss

### Problem

An expression in which a strict read or comparison gives U writes nothing (D-182). This is by design: "no value, do not write". But if U arises **for all inputs**, the property is never computed, and everything that depends on it silently stalls. The commit passes (`ok`), there is no diagnostic. Such an error can be found only by a check of meaning on a run.

### Minimal example

`probe/architect.cjs`, scenario Ye5. The sum of two components, if the record is not marked "unable":

```bsl
Obs: Model: ObsModel
: Attribute: unable
:: Condition: IsDefined($$.ref)
:: SetValue: @.ref.flag == "unable"
: Attribute: total
:: Condition: IsDefined($$.unable)
:: SetValue: $$.unable == true ? undefined : $$.v + @.ref.v
```

For a record without `flag` the comparison gives U. Result: `commit: ok=true; диагностик 0; предупреждений 0` (diagnostics 0; warnings 0), `unable` events: 0, `total`: 0 (by intent `unable = false`, `total = 10`).

**On the data.** The GCS sum in the sepsis model was written this way (R3, `reference/sepsis/EFFORT.md`, defect 2): `gcsUnable` from `flag == "unable"` on the "verbal" component, `gcsTotal` with `Condition: IsDefined($$.gcsUnable)`. The flag is absent on most records. On MIMIC demo, of 3210 GCS records the sum was never computed, and the CNS was "not assessable" in 770 of 770 suspected infections. Only the structural check of meaning found it; the validator and the engine were silent. The first case of the same kind is F2 of report 08 (strict `$.caseBaseline` inside `Filter`; the case was never resolved).

### What the model does now and what is wrong with it

- The fix is `IsDefined(@.gcsVerbalObservation.flag) && @.gcsVerbalObservation.flag == "unable"` (F ∧ U = F). It requires the author to remember 3VL at every comparison of an optional field. An LLM does not remember it.
- Such an error is caught only by checks of meaning (`eval/structure.cjs`, `eval/unknown.cjs`) after a full run, that is, only if they have already been written for this model.
- In T-434.A1 the narrow rule (b) that was found (a strict read of a non-candidate inside a HOF body) catches F2 (13 places in AKI), **but not GCS**: there is no HOF there, it is a top-level comparison. The pure rule (a) catches both, but gives 42 false positives on the repository applications.

### Options

1. **A warnings channel** in the result of `commit` / `load` and in MCP (a precondition of T-434.A1). Without it, no rule has anywhere to report. It is also needed for Ye9.2 (below).
2. **Static rule (b)** from T-434.A1, as is. Catches the F2 class.
3. **A static rule "comparison with a literal on an optional property of a relation":** `@.rel.attr == <literal>` or `!=`, where `attr` is not `Required` / not `Immutable` in the target model and is not under `IsDefined(@.rel.attr) &&`. Catches the GCS class. We did not measure the noise on the repository; it is worth measuring in the same way as for (a) and (b).
4. **A runtime counter:** a property with `SetValue` whose `Condition` was true N times while the value was never written (all U / ⊥). The summary comes on a separate diagnostics request (including via MCP) or at the end of the replay. Catches both classes and any future ones, without static analysis, but only on a run with data. For the PoC replayer this is enough: there is always a run.
5. **Change the semantics** (option (c) of T-434.A1): for example, `==` with a literal on ⊥ gives F. This diverges from the 3VL of the specification; we do not propose it.

We lean towards 1 + 4 (the runtime catches what the static analysis misses) and 2 as a cheap static layer. Rule 3 if the noise turns out to be small.

### Question

Do we build the warnings channel (1)? Which rule do we take: (b) from T-434.A1, the literal-comparison rule (3), the runtime counter (4)? If 4: where does it belong: in the commit result, in a separate diagnostics request, or only in the replay?

---

## Ye9. An inference that bounds its own grounds

### Problem

The episode end bounds the queries of the grounds from which it is itself derived: the episode evidence is the records from the start **to the end**, and the end is the first record without abnormality after which the hold has elapsed. This gives a ring through a query filter: `resolvedAt → creatinineEvidence → … → recoveryFrom → resolvedAt`. The engine accepts such a model (`E_DATAFLOW_CYCLE` does not fire), and in most scenarios it works correctly. It breaks if the ring contains a query that is **not bounded** by this boundary.

### Minimal example

`probe/cycle.cjs`: a scheme without a subject domain (`grounds`: evidence, `candidate`: candidate for the end, `endAt`: the end, `alt`: a query not bounded by the end):

```bsl
: Relation: grounds
:: SetValue: $($Model == "RecModel", t >= $.start, IsUndefined($$.endAt) == true || t <= $$.endAt)
: Relation: alt
:: SetValue: MinBy($($Model == "RecModel", kind == "b", bad == true, t >= $.start), $It.t)   # no t <= endAt
: Attribute: candidate
:: SetValue: IsDefined($$.alt) ? <first of kind b after lastBad> : <first after lastBad>
# option A: latch
: Attribute: endAt
:: Condition: IsDefined($$.candidate) && @("Clock").now - $$.candidate >= $.hold
:: SetValue: $.candidate
:: Immutable: 1
# option B: no Immutable, check in SetValue, ⊥ revokes
: Attribute: endAt
:: SetValue: (<the same> && <no bad record in the hold window>) ? $.candidate : undefined
```

Result (`665742ef`, 23 November):

| Scenario | Option A (`Immutable`) | Option B (⊥ revokes) |
| --- | --- | --- |
| S2: a late bad record in the hold window (legitimate revocation) | end 3 holds: no revision | end revoked; the `Delete` has 8 events in `Cause`, among them `r4.t`, `r4.bad` and the clock |
| S4: after the end of E1 a record of a new episode E2 arrives, and it falls into `alt` of E1 | end 3 holds, but `candidate` of E1 is empty, `alt = r3`: **the value stands without grounds** | end revoked, **`Delete` with `Cause []`**, the `grounds` of E1 open up, and `r3` is grounds of two episodes |

**On the data** (document 16, M9). In AKI v2.6–v2.8 `caseBaselineObservation` was built this way: "the first positive creatinine after `lowerLimit`", not bounded on the right by the episode end; `resolvedAt` was `Immutable`. In 5 MIMIC cases (M20364112, M21027282, M27411876, M27660781, M28258130) the end held only on the latch, with `recoveryFrom` deleted. The structural check showed this as class 3 of the log ("`resolvedAt ← recoveryFrom`: 5"), that is, as a harmless "grounds changed while the value stayed the same". When `Immutable` was removed in v2.9 (so that a late result would revise the end, P0058), these 5 ends began to be revoked with an empty `Cause`, and the episodes overlapped. The fix in the model is the pattern "all queries from which a boundary is derived are bounded by it" (`caseBaselineObservation` is taken from `creatinineEvidence`).

There are three questions.

### Ye9.1. Validator rule

**Now.** The pattern rests on the author's discipline. The error was in the model for three versions and was found only when `Immutable` was removed. The engine validator is silent: a ring through a query filter does not count as a cycle, and that is right (S1–S3 work).

**Option.** A warning: property P stands in the filter of query Q1 (`IsUndefined($$.P) == true || t <= $$.P`), Q1 is in the derivation chain of P, and the same chain has a query Q2 over the same candidates (the same candidate model and anchor) that is not bounded by P. The engine has a dependency graph; cycles are already checked with it. The alternative is a rule in the PoC model validator (`model/validate.cjs`), but the pattern is not medical; any model with episodes needs it.

**Question.** Will you take the rule into the engine validator (`axis-check` or the semantic analyser, via the Ye5.1 channel)? If not, confirm that a ring through a query filter is allowed by design and will stay allowed.

### Ye9.2. A current inference with deleted grounds

**Now.** Per D-182 item 3, an `Immutable` inference is not revoked even when a recomputation would give ⊥ or a different value. The engine reports nothing about this. In the export such an inference cannot be told apart from class 3 (same value, grounds changed): both have a deleted event in `Cause`. To understand that a value holds only on the latch, the analysis has to know that the property is `Immutable` and when the grounds were deleted. The engine does not store the latter: the replayer learns the moment of revocation by substituting `markDeleted` in `replayer/replay.cjs` (`deletedAt` is the number of the commit in which the event was deleted). This relies on the internal `_log`, not on a contract (document 18, recommendation 4).

**Options.**
1. The engine marks a suppressed revocation: when item 3 of D-182 keeps the value while a recomputation would give ⊥ or a different one, a warning goes through the Ye5.1 channel (property, base, recomputation inputs). Nothing is written to the graph.
2. The same, but as a fact in the graph (a system event "held by `Immutable`" with `Cause` = recomputation inputs), so that it is visible in the export and in the as-of-*t* view.
3. Do not change the engine; the analysis itself identifies the class from `Immutable` and `deletedAt`. Then we ask for a standard `deletedAt` (the moment an event is deleted) in the log, instead of substituting `markDeleted`.

**Question.** Does the engine recompute an `Immutable` property after it is written (that is, does it know that the value is "suppressed")? If yes, option 1 or 2? If no, do you agree to a standard `deletedAt` (option 3)?

### Ye9.3. Revocation by condition (`Revoke`)

**Now.** Without `Immutable`, the end is revoked via ⊥ from `SetValue` (D-182 item 2). If the revocation is caused by a found record (S2), its read goes into the `Cause` of the `Delete`: this works. If the inference became ⊥ because an input disappeared (S4), the `Cause` of the `Delete` is empty (the same case as Ye1b). In the graph a legitimate revocation ("abnormality found in the window") and a revocation due to a model error ("the candidate disappeared") look the same, `Delete`, and differ only in the contents of `Cause`.

**Option.** A separate restriction, for example:

```bsl
: Attribute: resolvedAt
:: SetValue: <candidate passed the hold> ? $.recoveryFrom : undefined
:: Revoke: Count($(<abnormality in the hold window>)) > 0
```

The value is revoked only when `Revoke` is true, and the `Cause` of the `Delete` is the reads of `Revoke`. A ⊥ from `SetValue` when a value is already written is not a revocation but a warning (Ye5.1). This is a controlled latch: the value holds as with `Immutable`, but is revoked on an explicit condition with explicit grounds. Risk: like `Immutable`, it can hide the S4 error: the value stays when the candidate has disappeared. Therefore the option is not usable without Ye9.2.

If Ye1b is solved by option 1, the `Delete` in S4 gets grounds, and `Revoke` is needed less: a legitimate revocation and an error become distinguishable by `Cause`.

**Question.** Is such a restriction needed in the language, or is ⊥ from `SetValue` enough together with the decisions on Ye1b and Ye9.2?

---

## What we do not ask for

- To change D-182: "unknown" is not materialised, ⊥ revokes. This works and the models need it.
- To bring `Condition` reads back into `Cause` (Ye1 of stage 1): the class is solved in the model by the rule "a check on an inference goes into `SetValue`" (M6, rule 11 of the model validator).
- To write a new event when the grounds shift with the same value (Ye2): replaced by a reading rule.

If the answers call for a specification, we are ready to provide acceptance probes for each item: `probe/architect.cjs` and `probe/cycle.cjs` print checkable lines, and the model regression is `sh repro/run.sh` (fingerprints of eight sets, about 2 h).
