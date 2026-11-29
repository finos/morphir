# mck/html-rendering Specification

## Purpose

Defines `morphir mck render`, which transforms `.mck` files or kit directories into standalone, offline HTML documents—both as a living specification view without a run report and as a conformance report view overlaying a verified `report.json`.

HTML output is strictly a read-only presentation layer over the `.mck` document AST and optional authoritative JSON report, enabling reviewers and implementors to inspect capability requirements, `#!markdown` prose, payloads, and failure diffs offline in any browser.

## Requirements

### Requirement: Standalone offline living specification view
`morphir mck render <file-or-dir> --output <file.html>` SHALL render a `.mck` file or kit directory into one self-contained HTML document that opens offline with zero remote assets. It SHALL render `#!markdown` blocks as formatted prose, display each case's metadata, capability tags, and `#!in`/`#!expect` payloads with modifier badges, and include a capability-tag index linking every capability to the cases requiring it.

#### Scenario: Single `.mck` file renders to offline HTML
- **WHEN** `morphir mck render spec/mck/ir/values.mck --output spec.html` runs
- **THEN** `spec.html` is written atomically, exits 0, contains no external `http://` or `https://` asset loads, renders all `#!markdown` blocks, and lists every case with its required capabilities

#### Scenario: Kit directory renders with capability index
- **WHEN** `morphir mck render spec/mck/ir --output kit.html` runs on a directory containing multiple `.mck` files
- **THEN** `kit.html` orders files deterministically, groups cases by file, and includes a capability index cross-referencing every required capability ID

### Requirement: Conformance report overlay view
When `--report <report.json>` is supplied to `morphir mck render`, the command SHALL validate the report against the MCK vNext report contract, join its records with the `.mck` kit by case ID and kit digest, and render a capability summary matrix (claimed, passed, failed, skipped, under-claims) alongside per-case verdicts, failure diffs, diagnostics, and recorded observations.

#### Scenario: Failing report renders cleanly for diagnostics
- **WHEN** `morphir mck render spec/mck/ir --report failing-report.json --output report.html` runs on a valid report containing failing cases
- **THEN** the command writes `report.html` showing the failure status and inline diffs and exits 0 without treating rendering as qualification

#### Scenario: Report with mismatched kit digest is rejected
- **WHEN** `--report` references a kit digest that differs from the kit directory being rendered
- **THEN** `morphir mck render` exits 1 with a digest-mismatch diagnostic and does not write the output file

### Requirement: Safe HTML generation and output protection
HTML rendering SHALL disable raw HTML pass-through in `#!markdown` blocks and HTML-escape all case IDs, metadata, payloads, observations, diagnostics, and diffs so untrusted fixtures cannot inject executable scripts. Rendering SHALL refuse to overwrite any input `.mck` file or the `--report` JSON input, including via filesystem aliases.

#### Scenario: Script tag in Markdown or payload is escaped
- **WHEN** a `#!markdown` block or `#!in` payload contains `<script>alert(1)</script>`
- **THEN** the generated HTML escapes the tag as literal text and contains no injected `<script>` element

#### Scenario: Output path matching the JSON report input is refused
- **WHEN** `morphir mck render spec/mck/ir --report report.json --output report.json` is invoked
- **THEN** the command exits non-zero and leaves `report.json` untouched
