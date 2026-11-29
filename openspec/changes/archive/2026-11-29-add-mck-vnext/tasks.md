# Tasks

Tasks in Groups 1–2 live in `finos/morphir` (runner-neutral rules, contracts, vocabulary, scripts, and cases). Tasks in Groups 3–6 live in `finos/morphir-dotnet` (via its corresponding repository-local adoption change in `Morphir.Conformance` and `Morphir.Mck`), and Group 7 verifies the three Day-1 vertical slices end to end without disturbing existing delegated Rust `morphir-mck` gates.

## 1. Embedded Engine Native AOT Spike (`finos/morphir-dotnet`)

- [x] 1.1 Run a bounded Native AOT publish check (`PublishAot=true`, `TreatWarningsAsErrors=true`) in `finos/morphir-dotnet` evaluating `Jint` with `AllowClr` disabled and explicit `JsObject`/`ClrFunction` host bindings plus statement, memory, recursion, and timeout limits (decision `DRV-1`); if unresolvable IL2xxx/IL3xxx warnings occur, switch to `Lua-CSharp` behind the same host primitive interface and verify zero AOT warnings across target profiles. (Landed in `finos/morphir-dotnet#716`, merge commit `efd20e61`.)
- [x] 1.2 Record the spike measurements (binary size delta, AOT warning count, bound enforcement check) in `finos/morphir-dotnet` documentation and verify the spike test suite passes on Windows x64, macOS arm64, and Linux x64. (Landed in `finos/morphir-dotnet#716`.)

## 2. Normative Morphir Contract, Capability Vocabulary, and `.mck` Format Spec (`finos/morphir`)

- [x] 2.1 Create the F# Morphir contract project at `spec/mck/contract/` (`morphir.toml`, `Mck.Document`, `Mck.Capabilities`, `Mck.Workspace`, `Mck.Report` for contract family `0.1.0-preview.1`, decision `CON-1`) and verify it compiles cleanly to Morphir IR using the `.NET` Morphir CLI with zero errors.
- [x] 2.2 Publish the derived JSON Schema projections under `website/static/schemas/mck/0.1.0-preview.1/` (`claims`, `index`, `observations`, `report`) and add a TypeScript drift check (`tools/check-mck-contract.ts` + unit tests) verifying that derived schemas match the compiled Morphir contract IR and enforce exact `$schema` URL matching.
- [x] 2.3 Author the unified capability vocabulary registry (`spec/mck/capabilities.toml` covering `ir.codec.*`, `ir.feature.*`, `mep.*`, `ext.*`, `runtime.*`, decision `CAP-1`) and pure prefix-matching / MEP `describe` projection test vectors; verify with unit tests covering full includes, exclusions, leaf overrides, and unknown-ID rejection.
- [x] 2.4 Author the normative `.mck` directive format specification (`spec/mck/case-format.md`, decision `FMT-1`) with positive and negative parser fixture files (unknown directives, Unix shebang pass-through, `--end` custom markers, prose vs. exact payload whitespace, `#!end`, `--encoding hex`, `--ref` confinement, `--eol`, `--no-eof-newline`, non-executable `#!markdown`) and verify all fixtures validate against the format rules.

## 3. `.mck` Parser, Checker, and Capability Engine (`finos/morphir-dotnet`)

- [x] 3.1 Implement the pure `.mck` lexer, parser, and offline validator (`morphir mck check`, decision `FMT-1`) in `Morphir.Conformance` using the `Mck.Document` contract types and verify all positive and negative `.mck` format fixtures from Task 2.4 pass with exact file/line diagnostics and exit codes (`0`, `1`, `2`). (Landed in `finos/morphir-dotnet#716`.)
- [x] 3.2 Implement `CapabilityClaimSet` (`{ include, exclude }`) resolution, vocabulary lookup, and deterministic MEP `describe` projection (decision `CAP-1`) in `Morphir.Conformance` and verify against the parent test vectors from Task 2.3. (Landed in `finos/morphir-dotnet#716`.)
- [x] 3.3 Document the `check` command and capability resolution rules in `finos/morphir-dotnet` CLI docs and verify `morphir mck check --help` matches the documented options. (Landed in `finos/morphir-dotnet#716`.)

## 4. Inverted-Control Workspace `prepare` and Independent `verify` (`finos/morphir-dotnet`)

- [x] 4.1 Implement `morphir mck prepare` (decision `EXE-1`) to hash the kit, filter cases by explicit `--claims`, write path-only `index.json` (`0.1.0-preview.1`) and exact raw `in/<caseId>/...` files/trees, and exclude all `#!expect` blocks; verify unit and integration tests prove zero `#!expect` leakage, exact binary/CRLF/no-eof-newline preservation, and exit 1 on empty selection. (Landed in `finos/morphir-dotnet#716`.)
- [x] 4.2 Implement `morphir mck verify` and the built-in comparators (`exact`, `json`, `ir-semantic`, `ion`, `diagnostic`, decision `VER-1`) to reload the kit independently, verify kit digest and complete case inventory, reject `actual/` path traversal, grade observations, emit bounded diffs, support `--check-underclaims`, and write `report.json`; verify with passing, over-claim, under-claim, missing-case, tampered-digest, and path-traversal tests. (Landed in `finos/morphir-dotnet#716`.)
- [x] 4.3 Add a thin convenience wrapper (`morphir mck run --kit ... --claims ... --exec ...`) chaining `prepare` → user command → `verify`, document the ~25-line binding integration pattern, and verify the documented workflow passes against a small sample binding harness. (Landed in `finos/morphir-dotnet#716`.)

## 5. Embedded Scriptable Driver and Bounded Host Primitives (`finos/morphir-dotnet`)

- [x] 5.1 Implement the six bounded host primitives (`meta`/`kit` without `#!expect`, `sandbox`, `process` with deadlines/stderr cap/process-tree cleanup, `mep` over `Morphir.Mep` and optional `WasmChannel`, `target`, `observe`/`actual`, decision `DRV-1`) behind the engine-neutral driver interface and verify hostile-script tests (path escape, `#!expect` access attempt, infinite loop, runaway child process) fail closed with cleanup. (Landed in `finos/morphir-dotnet#716`.)
- [x] 5.2 Wire `morphir mck run --kit <dir> --target <exe> [--target-arg ...] | --wasm <file>` in `Morphir.Mck` to execute kit-owned driver scripts, hash driver bytes into the kit digest, and invoke `verify`; verify process-based suites succeed on Windows x64 and Linux musl Native AOT without initializing `WasmEngine`, and verify missing target exits 2 without writing a report. (Landed in `finos/morphir-dotnet#716`.)
- [x] 5.3 Document the host primitives API (`spec/mck/drivers/README.md` in `finos/morphir` and runner CLI docs in `finos/morphir-dotnet`) and verify the documented driver example executes cleanly. (Landed in `finos/morphir#1208` and `finos/morphir-dotnet#716`.)

## 6. Standalone Offline HTML Renderer (`finos/morphir-dotnet`)

- [x] 6.1 Implement `morphir mck render <file-or-dir> --output <file.html>` (Living Spec View, decision `RND-1`) using `Markdig` with `.DisableHtml()` and strict HTML escaping over the `MckDocument` AST, including inline light/dark CSS, payload modifier badges, and a capability-tag cross-reference index; verify generated HTML opens offline with zero remote asset references and escapes `<script>` payloads in both `#!markdown` and `#!in`. (Landed in `finos/morphir-dotnet#716`.)
- [x] 6.2 Extend `morphir mck render` with `--report <report.json>` (Conformance Report Overlay) to validate the report schema and kit digest, render capability rollups (claimed, passed, failed, skipped, under-claims) and inline diffs, write atomically, refuse to overwrite any input `.mck` file or the JSON report, and exit 0 on valid failing reports; verify with unit and CLI tests covering passing, failing, mismatched-digest, and overwrite-refusal cases. (Landed in `finos/morphir-dotnet#716`.)

## 7. Day-1 Vertical Slices and End-to-End Verification (`finos/morphir` + `finos/morphir-dotnet`)

- [x] 7.1 Author three initial `.mck` vertical slices and reusable JS drivers in `finos/morphir`: `spec/mck/vnext/ir/values.mck` (canonical spelling + raw UTF-8 BOM rejection), `spec/mck/vnext/mep/frontend-bool.mck` + `spec/mck/drivers/mep-compile.js` (MEP `describe` projection + frontend IR capability check), and `spec/mck/vnext/runtime/cli-compile.mck` + `spec/mck/drivers/cli-compile.js` (CLI runtime observation); verify `morphir mck check` and `morphir mck render` succeed on all three. (Landed in `finos/morphir#1208` and verified with `Morphir.Mck` in `finos/morphir-dotnet#716`.)
- [x] 7.2 Execute end-to-end verification across all three pillars—an inverted-control ~25-line test loop on `values.mck`, a live MEP extension run on `frontend-bool.mck`, and a live `.NET` CLI run on `cli-compile.mck`—rendering offline HTML reports for each and confirming all existing delegated Rust `morphir-mck` CI gates remain green and unchanged. (Verified end-to-end with merged `finos/morphir-dotnet#716` `morphir-mck`: all 3 pillars `qualified: true` + offline HTML reports; `CI/Rust conformance` green on `e716947d0`.)

## Workflow follow-up

- Create and link the owning Beads epic and `finos/morphir-dotnet` adoption OpenSpec change once this proposal is approved.
- Follow `AGENTS.md` for review, archive, tracker closure, and release approval; plan legacy Rust `morphir-mck` suite migration and retirement in separate follow-up changes after parity is established.
