# mck/case-format Specification

## Purpose

Defines the directive-based `.mck` compatibility case file format, per-directive whitespace handling, binary and exact-byte payload modifiers, non-executable `#!markdown` documentation blocks, and offline structural validation (`check`).

A `.mck` file groups one or more compatibility cases with plain-text narrative and unescaped multiline or binary payloads:

```text
#!defaults
requires = ["ir.v4.json", "ir.v4.yaml"]
op = "ir.canonical"

#!case values-0002 Variable spelling
#!markdown
A bare variable reference in v4 IR.

#!in value.yaml
Variable: x
#!end

#!expect canonical.json --compare exact
{ "Variable": "x" }
#!end
```

## Requirements

### Requirement: Closed directive grammar
A `.mck` file SHALL be split into blocks strictly by lines beginning at column 0 with `#!` followed by one of the closed directive keywords: `defaults`, `case`, `markdown`, `meta`, `in`, `expect`, `script`, or `end`. Any other `#!<word>` token at column 0 outside an explicit custom `--end` block SHALL be rejected as a syntax error, while Unix shebang lines beginning with `#!/` SHALL pass through as ordinary content.

#### Scenario: Unknown directive is rejected
- **WHEN** a `.mck` file contains `#!exepct canonical.json` at column 0
- **THEN** parsing fails with a syntax diagnostic identifying the file, line number, and unknown directive name

#### Scenario: Unix shebang inside a payload is preserved
- **WHEN** a `#!in script.py` block contains `#!/usr/bin/env python3` as its first line
- **THEN** the line is preserved verbatim in the payload bytes and does not split the block

#### Scenario: Custom block terminator protects literal directive text
- **WHEN** a block header specifies `--end EOF_MARKER` and its body contains `#!in literal.txt`
- **THEN** the parser treats `#!in literal.txt` as literal content until a line equal to `EOF_MARKER`

### Requirement: Per-directive whitespace modes
The `.mck` parser SHALL apply whitespace rules determined by the directive kind rather than one uniform rule across the file: prose directives (`case`, `markdown`) SHALL trim leading and trailing blank lines; structured and code directives (`defaults`, `meta`, `script`) SHALL ignore leading and trailing blank lines; and payload directives (`in`, `expect`) SHALL start on the immediately following line and preserve every line verbatim without silent trimming.

#### Scenario: Prose and metadata allow blank lines
- **WHEN** a `#!markdown` block or `#!meta` TOML block has blank lines before and after its content
- **THEN** parsing succeeds and trims outer blank lines from the prose description without altering payload blocks

#### Scenario: Payload preserves internal and trailing blank lines
- **WHEN** a `#!expect output.yaml` block is followed immediately by a blank line and then `#!end`
- **THEN** the expected payload retains that trailing blank line verbatim

#### Scenario: Optional `#!end` allows spacing between payload blocks
- **WHEN** a `#!in a.yaml` block is closed by `#!end`, followed by two blank lines and `#!in b.yaml`
- **THEN** `a.yaml` ends before `#!end`, the intervening blank lines are ignored, and stray non-blank text outside a block fails parsing

### Requirement: Binary, exact-byte, and external reference payload modifiers
`#!in` and `#!expect` directives SHALL support explicit modifiers for non-UTF-8 or exact-byte payloads: `--encoding hex` for inline hexadecimal byte sequences, `--ref <relative-path>` for external fixture files confined within the kit root, `--eol lf|crlf` for explicit line-ending encoding, and `--no-eof-newline` to omit the final newline byte. Combining inline content with `--ref` SHALL be rejected.

#### Scenario: Inline hex payload decodes to raw bytes
- **WHEN** a case declares `#!in bom.json --encoding hex` with body `ef bb bf 7b 7d`
- **THEN** the materialized input file contains the exact five bytes `0xEF 0xBB 0xBF 0x7B 0x7D`

#### Scenario: External binary reference is confined to the kit root
- **WHEN** a case declares `#!in guest.wasm --ref ../outside.wasm`
- **THEN** validation rejects the case with a path-confinement error before execution

#### Scenario: Multi-file paths materialize as directory trees
- **WHEN** a case declares `#!in tree/manifest.yaml` and `#!in tree/modules/main.yaml`
- **THEN** both paths validate as normalized slash-separated relative paths with no duplicates or traversal segments

### Requirement: Non-executable Markdown documentation blocks
`#!markdown` blocks SHALL be stored strictly as non-executable documentation metadata attached to the enclosing file or case. The `.mck` parser SHALL NOT extract cases, inputs, commands, expectations, or metadata from Markdown headings or fenced code blocks inside `#!markdown`.

#### Scenario: Code fence inside Markdown is not executed
- **WHEN** a `#!markdown` block contains a fenced JSON code block illustrating an example payload
- **THEN** the parser records the raw Markdown string as documentation and creates zero input or expectation entries from the fence

### Requirement: Offline kit validation
Checking a `.mck` file or directory SHALL validate UTF-8 encoding, closed directives, TOML syntax in `#!defaults` and `#!meta`, globally unique case IDs across the kit, valid capability identifiers, confined and existing `--ref` fixtures, and valid `--compare` modes without executing any target or driver script.

#### Scenario: Duplicate case IDs fail offline validation
- **WHEN** two `.mck` files in the same kit directory define `#!case values-0002`
- **THEN** offline validation exits non-zero and reports both file locations for the duplicate ID

#### Scenario: Clean kit passes offline validation
- **WHEN** offline validation runs on a well-formed `.mck` directory with all referenced fixtures present
- **THEN** it exits 0 and reports the count of files, cases, and zero errors
