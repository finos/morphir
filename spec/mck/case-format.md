# `.mck` Directive Case Format Specification (`0.1.0-preview.1`)

The `.mck` format is a Morphir-native, plain-text, directive-driven compatibility case format inspired by `txtar` and `.NET` Polyglot Notebooks. It keeps human prose, multiline text payloads, binary fixtures, directory trees, and fixed expectations readable in source control without JSON escaping noise.

## 1. Closed Directive Set

A `.mck` file MUST be valid UTF-8 without a byte-order mark (BOM). Directives begin at column 0 with `#!` followed by one of exactly eight keywords:

| Directive | Body mode | Purpose |
| --- | --- | --- |
| `#!defaults` | Structured (TOML) | File-level defaults inherited by subsequent cases (`requires`, `op`, `driver`, `node`, `irVersion`, parameters). |
| `#!case <id> [title]` | Prose (Markdown) | Starts a new case with a kit-unique `<id>` and optional human title; text immediately below is case prose. |
| `#!markdown` | Prose (Markdown) | Non-executable Markdown documentation attached to the file (before the first `#!case`) or to the current case. |
| `#!meta` | Structured (TOML) | Per-case TOML metadata overriding `#!defaults`. |
| `#!in <path> [modifiers...]` | Exact payload | Case input file or tree entry materialized by `prepare` / `ctx.kit`. |
| `#!expect <path> [modifiers...]` | Exact payload | Fixed expected output or diagnostic; stripped during `prepare` and hidden from drivers, read only by `verify`. |
| `#!script` | Structured (JS) | Optional inline driver script for one-off scenarios (most cases reference a shared driver via `driver = "..."` in `#!meta`). |
| `#!end` | Closer | Optional explicit block closer allowing visual blank lines between blocks. |

### Directive Recognition Rules

- Only lines starting at column 0 with `#!` followed by a known keyword (`defaults`, `case`, `markdown`, `meta`, `in`, `expect`, `script`, `end`) end the current block and start a new one (unless inside an active custom `--end <marker>` block).
- Unix shebangs starting with `#!/` (e.g. `#!/usr/bin/env python3`) are NOT directives and pass through verbatim as payload content.
- Any unknown `#!<identifier>` at column 0 outside a custom `--end <marker>` block is a syntax error (so typos such as `#!exepct` fail loudly).
- Any non-blank text after `#!end` before the next `#!<directive>` is a syntax error.

## 2. Per-Directive Whitespace Modes

Whitespace handling is determined by the directive kind:

1. **Prose (`#!case`, `#!markdown`):** Leading and trailing blank lines are trimmed. `#!markdown` is strictly non-executable documentation; the parser MUST NOT extract cases, inputs, or expectations from Markdown headings or fenced code blocks.
2. **Structured / Code (`#!defaults`, `#!meta`, `#!script`):** Leading and trailing blank lines are ignored.
3. **Exact payload (`#!in`, `#!expect`):** Content begins on the immediately following line and preserves every line verbatim up to `#!end`, a custom `--end <marker>`, or the next directive line. No leading or trailing blank lines inside the block are silently stripped.

## 3. Payload Modifiers

`#!in` and `#!expect` accept explicit CLI-style modifiers on the directive header line:

- `--encoding utf-8|hex` — Defaults to `utf-8`. With `hex`, whitespace-separated lowercase or uppercase hexadecimal byte pairs decode to exact raw bytes; odd nibbles or non-hex tokens fail parsing.
- `--ref <relative-path>` — Copies exact raw bytes from an external fixture file relative to the kit root. Traversal (`..`), absolute paths, backslashes, and escapes outside the kit root are rejected. Combining `--ref` with a non-empty inline body is rejected.
- `--eol lf|crlf` — Normalizes inline text line endings to `\n` (`lf`, default) or `\r\n` (`crlf`). Cannot be combined with `--encoding hex` or `--ref`.
- `--no-eof-newline` — Omits the final line-break byte from an inline text payload. Cannot be combined with `--encoding hex` or `--ref`.
- `--end <marker>` — Terminates the block only on a line exactly equal to `<marker>`, allowing literal `#!<directive>` lines inside payloads or `#!markdown` examples. Missing `<marker>` before EOF is a syntax error.
- `--compare exact|json|ir-semantic|ion|diagnostic` — Valid on `#!expect` only; selects the built-in verifier comparator (defaults to `exact`).

## 4. Paths and Case Identity

- Logical `<path>` arguments on `#!in` and `#!expect` MUST be relative, `/`-separated, non-empty, without `.`, `..`, backslashes, or duplicate paths within the same case section. Subpaths (e.g. `tree/manifest.yaml`) materialize as directory trees.
- Case IDs MUST be globally unique across all `.mck` files in a kit directory.
- Every capability ID listed in `requires` MUST exist in `spec/mck/capabilities.toml` (or match its registered vocabulary grammar).
