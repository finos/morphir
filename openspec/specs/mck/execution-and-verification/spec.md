# mck/execution-and-verification Specification

## Purpose

Defines the two MCK vNext execution paths—inverted control (`prepare` → native observations → `verify`) for library bindings and embedded scriptable protocol execution (`run`) over bounded host primitives for extensions and runtimes—together with independent grading and unified verification reports.

Both paths share one kit digest, one observations handoff, and one independent `verify` command so expected outputs are never exposed to subjects under test and reports remain reproducible and tamper-evident.

## Requirements

### Requirement: Inverted-control workspace preparation for library bindings
`morphir mck prepare` SHALL read a validated kit and an explicit claims file, select every case whose `requires` list is satisfied by the claims, compute the kit SHA-256 digest, and materialize an isolated workspace containing a path-only `index.json` plus exact raw input files and directory trees under `in/`. Materialization SHALL exclude all `#!expect` blocks and expected fixture paths from the workspace.

#### Scenario: Prepare materializes raw inputs without expectations
- **WHEN** `morphir mck prepare --kit spec/mck/ir --claims claims.toml --out .mck-work` runs
- **THEN** `.mck-work/index.json` lists every selected case with relative `in/<caseId>/...` paths and kit digest, all input files contain exact raw bytes, and no `#!expect` content exists anywhere under `.mck-work`

#### Scenario: Prepare refuses an empty case selection
- **WHEN** a claims file matches zero cases in the selected kit
- **THEN** `prepare` exits 1 with a diagnostic stating that no cases were selected

### Requirement: Observation-only handoff for bindings
A library binding test harness SHALL record raw observations in `observations.json` referencing any multiline, binary, or multi-file outputs written under `actual/<caseId>/...` without computing pass/fail verdicts. `morphir mck verify` SHALL reject observations that omit required cases, duplicate case IDs, reference paths escaping `actual/`, or carry a mismatched kit digest.

#### Scenario: Missing required case fails verification
- **WHEN** `observations.json` omits one case required by the recorded claims and kit digest
- **THEN** `morphir mck verify` exits 1 and reports the missing case ID

#### Scenario: Path traversal in observation output is rejected
- **WHEN** an observation record sets `outputPath` to `../outside.json`
- **THEN** `morphir mck verify` exits 1 with a path-confinement error before reading the file

### Requirement: Embedded scriptable driver execution for extensions and runtimes
`morphir mck run` SHALL execute stateful protocol and runtime suites by running kit-owned driver scripts in an embedded sandboxed scripting engine with explicit target selection (`--target` or `--wasm`). Driver scripts SHALL interact with the outside world exclusively through bounded host primitives (`meta`, `kit`, `sandbox`, `process`, `mep`, `target`, `observe`, `actual`) and SHALL have no access to `#!expect` data, ambient environment variables, network, or host paths outside the sandbox.

#### Scenario: Driver runs a real MEP extension directly without a custom adapter
- **WHEN** `morphir mck run --kit spec/mck/mep --target /abs/path/to/extension --out .mck-work` runs
- **THEN** the runner executes the kit's MEP driver script over Content-Length JSON-RPC 2.0, records observations and actual outputs, and exits cleanly when verification passes

#### Scenario: Driver script cannot read expected outputs
- **WHEN** a driver script attempts to read `#!expect` data or a path outside its sandbox
- **THEN** the host primitive refuses access and fails the case with a runner-sandbox error

#### Scenario: Runaway driver or target subprocess is terminated under bounds
- **WHEN** a driver script exceeds its statement/time limit or a spawned target subprocess exceeds its timeout
- **THEN** the runner terminates the script and the entire subprocess tree, records a bounded timeout error, and exits 1

### Requirement: Cross-platform availability without native WASM runtime coupling
The core `.NET` MCK runner commands (`check`, `prepare`, `run`, `verify`, `render`) and its embedded scripting driver SHALL run on all supported `.NET` platforms and offerings, including Native AOT on Windows x64 and Linux musl. Only cases that explicitly execute an in-process WASM guest via the `.NET` WASM engine SHALL depend on WASM engine availability.

#### Scenario: Runner executes process-based suites on Windows x64
- **WHEN** `morphir mck run` executes a stdio MEP or CLI suite on Windows x64 Native AOT
- **THEN** the embedded scripting engine and process primitives succeed without loading the native WASM engine

### Requirement: Independent verification and built-in comparison modes
`morphir mck verify` SHALL independently reload the kit, verify its SHA-256 digest and driver-script hashes, grade every required observation against `#!expect` using the declared `--compare` mode (`exact`, `json`, `ir-semantic`, `ion`, or `diagnostic`), and write a consolidated `report.json` with per-case verdicts, diffs for failures, and per-capability rollups.

#### Scenario: Independent verify recomputes verdicts from raw observations
- **WHEN** `morphir mck verify --kit spec/mck/ir --work .mck-work --report report.json` runs after a binding writes valid observations
- **THEN** `verify` grades every case against `#!expect`, writes `report.json` with the verified kit digest and capability rollup, and exits 0 only when all required cases pass

#### Scenario: Comparison mismatch emits bounded diff and exits non-zero
- **WHEN** an observed output differs from `#!expect` under the case's `--compare` mode
- **THEN** `verify` records `fail` with a bounded diff in `report.json`, marks the required capability unqualified, and exits 1

### Requirement: Explicit target and claims selection with consistent exit codes
`prepare`, `run`, and `verify` SHALL require explicit selection of kit, claims (or MEP `describe` target), and target executable with no implicit discovery or fallback. All MCK vNext commands SHALL exit `0` on qualified success, `1` on validation, verification, or runtime failure, and `2` on CLI usage errors without writing a report.

#### Scenario: Missing target is a usage error
- **WHEN** `morphir mck run --kit spec/mck/mep` is invoked without `--target` or `--wasm`
- **THEN** the command prints a usage error on stderr, writes no report, and exits 2
