# Proposal

## Why

Connecting a language binding, extension, or Morphir runtime to the Morphir Compatibility Kit (MCK) carries too much friction, and adding or maintaining compatibility suites is too expensive. Today MCK spans six separate bespoke JSON-over-stdio adapter protocols (IR, three Package drafts, Workbench, Metadata/Node-Address, Bounded Reader), four incompatible capability schemas, and compiled per-suite runner state machines split across Rust (`morphir-mck`) and `.NET` (`Morphir.Mck`). Onboarding a Rust binding currently requires ~4,300 lines of custom adapter glue (`ecosystem/morphir-rust/crates/morphir-mck-adapter`), while adding a new protocol suite requires new compiled runner code in `.NET` or Rust.

Now that Decision 0004 has moved future shared MCK runner development into the `.NET` host (`finos/morphir-dotnet`) while keeping runner-neutral rules and data in `finos/morphir`, we have the right moment to establish a unified, low-friction MCK vNext architecture covering all three pillars—**IR bindings**, **extension capabilities**, and **Morphir runtimes**—before building more single-purpose runners.

## What Changes

Follow two subjects onboarding to one unified kit:

```text
  spec/mck/ (Morphir F# contract + .mck cases + embedded JS drivers + fixtures)
                          │
            ┌─────────────┴─────────────┐
            ▼                           ▼
   [Library Binding (IR)]     [Extension / Runtime]
   morphir mck prepare        morphir mck run
     → path-only index.json     → embedded JS driver (real MEP / WASM / CLI)
     → raw in/ files            → writes actual/ + observations.json
            │                           │
   ~25-line native test                 │
   writes actual/ +                     │
   observations.json                    │
            └─────────────┬─────────────┘
                          ▼
                  morphir mck verify   ──►  morphir mck render (offline HTML)
```

- **Define all MCK rules, formats, and contracts in `finos/morphir`, using Morphir itself as the schema source of truth.** Author the normative MCK contract family (`0.1.0-preview.1`: `.mck` document AST, capability claim sets, prepared workspace index, observations, and verification report) as an F# Morphir model under `spec/mck/contract/` (`morphir.toml`), compiled natively by the `.NET` host. Any published JSON Schema (`$schema` URLs under `website/static/schemas/mck/0.1.0-preview.1/`) is a derived projection, never a hand-authored authority.
- **Introduce a Morphir-native `.mck` directive case format** inspired by `txtar` and `.NET` Polyglot Notebooks (`#!defaults`, `#!case`, `#!markdown`, `#!meta`, `#!in`, `#!expect`, `#!script`, optional `#!end`). Per-directive whitespace handling allows `#!markdown` prose and `#!meta` TOML to breathe naturally while keeping `#!in` and `#!expect` byte-exact, with explicit modifiers for inline hex, external binary file references (`--ref`), line endings (`--eol`), trailing-newline control (`--no-eof-newline`), and comparison modes (`--compare`).
- **Unify capabilities into one hierarchical `{ include, exclude }` vocabulary** spanning IR codecs, IR semantic features (Decision 0002), MEP/extension roles, and Morphir runtimes. Project existing MEP `describe` responses into the same claim set without breaking MEP, and enforce two-way verification (failing over-claims and surfacing under-claims).
- **Replace bespoke library adapter protocols with inverted control (`prepare` → native test → `verify`).** `morphir mck prepare` materializes only the cases matching a binding's claimed capabilities into raw files/directories on disk plus a path-only `index.json` (with `#!expect` stripped). Bindings run a ~25-line loop in their own language's test runner, write raw outputs to `actual/` + `observations.json`, and let `morphir mck verify` grade everything independently against the hashed kit.
- **Add an embedded JavaScript driver in `finos/morphir-dotnet`** for stateful protocol and runtime suites (MEP guests, WASM hosts, CLI workflows, future protocols). The `.NET` runner exposes a small, bounded, engine-neutral set of host primitives (`kit`, `sandbox`, `process`, `mep`, `target`, `observe`/`actual`) with zero access to `#!expect`, so new protocol suites live as hashed driver scripts and `.mck` cases in `finos/morphir` rather than compiled per-suite runners.
- **Add standalone offline HTML rendering (`morphir mck render`)** in `finos/morphir-dotnet` that transforms `.mck` files or kit directories into both a **living specification view** (rendering `#!markdown` prose, capability indexes, and payloads without a run) and a **conformance report view** (overlaying a verified `report.json` with capability summaries, inline diffs, and captured observations).
- **Keep existing delegated Rust `morphir-mck` gates untouched.** This change introduces the vNext contract, format, and `.NET` runner alongside existing gates; retiring legacy IR/package/workbench gates happens in separate follow-up changes after parity is proven.

## Capabilities

### New Capabilities

- `mck/case-format`: The `#!` directive-based `.mck` file format, per-directive whitespace modes, exact/binary/reference modifiers, `#!markdown` non-executable documentation blocks, and offline syntax/integrity checking (`check`).
- `mck/contract-and-capabilities`: The F# Morphir contract model (`spec/mck/contract/`) as the normative schema source of truth (`0.1.0-preview.1`), the unified hierarchical `{ include, exclude }` capability vocabulary, MEP `describe` projection, and two-way claim verification rules.
- `mck/execution-and-verification`: The `.NET` MCK runner's two execution models—inverted control (`prepare` / `verify`) for library bindings and embedded JS driver execution (`run`) over bounded host primitives for extensions and runtimes—and unified verification reports.
- `mck/html-rendering`: Standalone offline HTML transformation (`render`) of `.mck` files and directories into living specification pages and conformance report overlays.

### Modified Capabilities

None. `mck/standalone-runner` and `mep/generic-guest-profile` remain unchanged; existing delegated `morphir-mck` commands keep their contract and CI gates during the transition.

## Tracking

- OpenSpec change: `openspec/changes/add-mck-vnext/`.
- Related decisions:
  - [Decision 0004: The MCK runner moves to the .NET host](../../../kb/bundles/morphir/morphir-package-system/decisions/0004-the-mck-runner-moves-to-the-dotnet-host.md)
  - [Decision 0002: Extensions declare IR capability sets](../../../kb/bundles/morphir/morphir-extensions/decisions/0002-extension-capability-sets.md)
  - [Decision 0004 (CLI): One version per contract family, carried by a published schema](../../../kb/bundles/morphir/morphir-cli/decisions/0004-one-preview-version-per-contract-family.md)
- Implementation repository: `finos/morphir-dotnet` (requires a repository-local adoption change for runner implementation in `Morphir.Conformance` and `Morphir.Mck`; no submodule pin update is part of this proposal).
- Owning Beads epic: create and link once this proposal is reviewed and accepted.

## Impact

- **`finos/morphir` (rules, contracts, data):** Adds `spec/mck/contract/` (F# Morphir contract project), `.mck` format specification, unified capability vocabulary registry, reusable embedded JS protocol drivers (`spec/mck/drivers/`), initial `.mck` Day-1 vertical-slice kits (IR, MEP extension capabilities, WASM/CLI runtime), and derived JSON Schema projections under `website/static/schemas/mck/0.1.0-preview.1/`.
- **`finos/morphir-dotnet` (runner implementation):** Adds `.mck` parser/checker, Morphir-derived contract types, `prepare`, `run` (with embedded JS engine and bounded host primitives), `verify`, and `render` (`Markdig`-based offline HTML) under `Morphir.Conformance` and `Morphir.Mck`, keeping full Native AOT compatibility across all six supported platforms (including Windows x64 and Linux musl).
- **Ecosystem bindings & extensions:** No breaking change to existing adapters or published extension bundles. New or migrating bindings can adopt the ~25-line inverted-control flow instead of maintaining bespoke NDJSON adapter binaries; extensions and runtimes connect directly over real MEP/WASM/CLI protocols with zero test-only adapter code.
