# mck/contract-and-capabilities Specification

## Purpose

Defines the Morphir-authored contract family for MCK vNext (`spec/mck/contract/`), its family versioning rules, the unified hierarchical `{ include, exclude }` capability vocabulary spanning IR, extensions, and runtimes, projection from MEP `describe` claims, and two-way claim verification.

All MCK vNext artifacts share one contract family version (`0.1.0-preview.1`) whose authoritative types and wire rules live as a Morphir model in `finos/morphir`. Capabilities form a dot-separated prefix tree (`<domain>.<area>[.<feature>]*`) so one `{ include, exclude }` structure expresses full coverage, partial coverage with exclusions, and per-profile narrowing without separate schemas.

## Requirements

### Requirement: Morphir model as normative contract source of truth
The MCK vNext contract family (`Document`, `Capabilities`, `Workspace`, and `Report` types) SHALL be authored as a runner-neutral Morphir model in `finos/morphir` (`spec/mck/contract/`) using algebraic data types, with compiled Morphir IR as its canonical exchange artifact. Any published JSON Schema under `website/static/schemas/mck/<version>/` SHALL be a derived projection of that Morphir model and SHALL NOT introduce hand-authored rules that diverge from it.

#### Scenario: Contract model compiles cleanly with Morphir
- **WHEN** the contract project in `spec/mck/contract/` is compiled with the Morphir CLI
- **THEN** compilation succeeds with zero errors and emits valid Morphir IR defining all contract family types

#### Scenario: Derived JSON Schema agrees with the Morphir contract
- **WHEN** the contract drift check compares the Morphir contract model against the published JSON Schema files for `0.1.0-preview.1`
- **THEN** any missing, renamed, or mismatched field fails the check

### Requirement: Single contract family version with exact prerelease matching
All JSON documents in the MCK vNext family (`claims`, `index`, `observations`, `report`) SHALL carry a required first member `"$schema"` naming `https://morphir.finos.org/schemas/mck/0.1.0-preview.1/<document>.schema.json`, and TOML documents SHALL carry the matching `#:schema` directive. Readers SHALL match prerelease `$schema` URLs as exact text and reject unknown or mismatched versions without conversion.

#### Scenario: Exact prerelease schema URL is accepted
- **WHEN** a reader loads an `observations.json` whose first member is `"$schema": "https://morphir.finos.org/schemas/mck/0.1.0-preview.1/observations.schema.json"`
- **THEN** the reader accepts the document version

#### Scenario: Unknown prerelease schema URL is rejected
- **WHEN** a reader loads a document whose `"$schema"` names `0.1.0-preview.2` or omits `"$schema"`
- **THEN** the reader rejects the document with a version-mismatch error before evaluating any records

### Requirement: Unified hierarchical capability vocabulary
Capability identifiers SHALL follow a single hierarchical dot-separated grammar across four namespaces: IR codecs (`ir.codec.<major>.<profile>[.<layout>[.<node>]]`), IR semantic features (`ir.feature.<area>[.<tag>]`), extensions and MEP (`mep.<line>.<surface>`, `ext.<role>.<ir.feature.*>`), and Morphir runtimes (`runtime.<kind>.<profile>[.<feature>]`). All identifiers referenced in `.mck` cases MUST exist in the parent-owned vocabulary registry.

#### Scenario: Unknown capability identifier fails kit check
- **WHEN** a `.mck` case lists `requires = ["ir.codec.v4.nonexistent"]`
- **THEN** kit validation fails and identifies the unregistered capability ID

#### Scenario: Prefix claim covers its descendant capabilities
- **WHEN** a target claims `include = ["ir.codec.v4.json"]` with an empty `exclude` list
- **THEN** any case requiring `ir.codec.v4.json.single.value` is selected as claimed

### Requirement: Include and exclude claim resolution
A target's capability claim set SHALL be represented as `{ include, exclude }` lists of capability identifiers. A capability ID `r` SHALL be considered claimed if and only if at least one entry in `include` equals `r` or is a dot-segment prefix of `r`, and no entry in `exclude` equals `r` or is a dot-segment prefix of `r`. A case is required if and only if every ID in its `requires` list is claimed.

#### Scenario: Exclusion narrows a broader include prefix
- **WHEN** a frontend claims `include = ["ext.frontend.ir.feature.types"]` and `exclude = ["ext.frontend.ir.feature.types.variables"]`
- **THEN** a case requiring `ext.frontend.ir.feature.types.record` is required and a case requiring `ext.frontend.ir.feature.types.variables` is not claimed

#### Scenario: Narrow leaf include replaces separate profile limits
- **WHEN** a binding claims `include = ["ir.codec.v4.json", "ir.codec.v4.ion.single.value"]`
- **THEN** v4 Ion `Value` single-file cases are required while v4 Ion `Type` and tree cases remain not claimed

### Requirement: Deterministic projection from MEP describe claims
For MEP extensions, the runner SHALL deterministically project the guest's `morphir.extension.describe` claim set (including protocol versions, roles, model transport tuples, and IR feature capability sets) into the unified `{ include, exclude }` claim set without requiring a separate hand-authored capabilities file.

#### Scenario: MEP guest describe response projects into capability claims
- **WHEN** an extension responds to `morphir.extension.describe` claiming `0.2.0-draft.1`, JSON `compileModel` for IR `4.0.0`, and `lowers.types = full`, `lowers.values = none`
- **THEN** the projected claim set includes `mep.0_2.model-transport.json` and `ext.frontend.ir.feature.types` and does not include `ext.frontend.ir.feature.values`

### Requirement: Two-way capability claim verification
Verification SHALL evaluate claims in both directions: any required case that fails, errors, or is missing from observations SHALL cause verification to fail as an over-claim; when unclaimed probing is enabled (`--check-underclaims`), any unclaimed case that passes SHALL be reported as an under-claim so stale exclusions are detected.

#### Scenario: Failing required case fails verification as over-claim
- **WHEN** a target claims `ir.codec.v4.json.single.value` and a case requiring that capability fails
- **THEN** verification records `fail`, marks the capability unqualified, and exits 1

#### Scenario: Passing excluded case reports an under-claim
- **WHEN** verification runs with `--check-underclaims` and an excluded capability's case passes
- **THEN** verification records `under-claim` for that case and flags the stale exclusion in the capability summary
