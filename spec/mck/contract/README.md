# MCK vNext Contract Model (`0.1.0-preview.1`)

This directory is the normative Morphir contract source of truth for the MCK vNext contract family (`0.1.0-preview.1`), authored in F# and compiled natively by the `.NET` Morphir CLI (`Morphir.Frontend.FSharp`).

## Modules

- `src/Capabilities.fs` — Unified hierarchical capability IDs, `{ include, exclude }` claim sets, and per-capability rollups.
- `src/Document.fs` — `.mck` directive AST, per-directive whitespace modes, payload modifiers, and comparison modes.
- `src/Workspace.fs` — Materialized `index.json` workspace contract and raw `observations.json` handoff contract.
- `src/Report.fs` — Independent verification report contract (`report.json`) and verdict types.

## Wire Mapping

- Record field `Schema` serializes on the wire as `"$schema"` and MUST be the first member of every JSON document in the family (`https://morphir.finos.org/schemas/mck/0.1.0-preview.1/<document>.schema.json`).
- All other record fields serialize in `lowerCamelCase`.
- Discriminated union enum cases serialize in `kebab-case` (e.g. `IrSemantic` → `"ir-semantic"`, `NotClaimed` → `"not-claimed"`, `UnderClaim` → `"under-claim"`, `SandboxRefused` → `"sandbox-refused"`, `LibraryBinding` → `"library-binding"`).
- Published JSON Schemas under `website/static/schemas/mck/0.1.0-preview.1/` are derived projections checked against the compiled Morphir IR by `tools/check-mck-contract.ts`.
