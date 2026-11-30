---
id: morphir-cli
title: Morphir CLI
sidebar_label: Morphir CLI
sidebar_position: 5
---

# Morphir CLI

The **Morphir CLI** is the .NET `morphir` from [finos/morphir-dotnet](https://github.com/finos/morphir-dotnet).
finos/morphir builds, qualifies and releases it from a pinned commit of that source; see
[Installing Morphir](https://github.com/finos/morphir/blob/main/INSTALLING.md) for the four offerings (Native AOT,
self-contained and framework-dependent `morphir`, and the `Morphir.Tool` package with `dotnet-morphir`).

:::warning The Rust CLI was deleted
Until 10 November 2026 this page described a Rust `morphir` built from `crates/morphir` in finos/morphir. That
CLI was deleted. Its releases up to `v0.4.0-beta.12` stay downloadable but are not updated. Everything below
[Using the Morphir CLI (.NET)](#using-the-morphir-cli-net) describes the Rust CLI and is kept for readers of those
releases. It is not the behavior of the current Morphir CLI.

For the Go-based Morphir CLI (including WIT pipeline commands), see **[Morphir Go](morphir-go-preview.md)** in [finos/morphir-go](https://github.com/finos/morphir-go).
:::

## Installation

See [Installing Morphir](https://github.com/finos/morphir/blob/main/INSTALLING.md). Official releases are on
[finos/morphir releases](https://github.com/finos/morphir/releases) under tags `v<version>`; the tags up to
`v0.4.0-beta.12` are releases of the Rust CLI. To set up a project's whole toolchain, use the experimental
[`morphirup`](https://github.com/finos/morphir/blob/main/INSTALLING.md#set-up-a-project-with-morphirup-experimental).

## Verify installation

```shell
morphir --version
```

## Command availability after the move

The table compares the top-level commands of the deleted Rust CLI with the .NET CLI at the commit finos/morphir
pins today (`ecosystem/morphir-dotnet`, recorded in `.config/cli-release.json`). "Not in the .NET CLI" means the
command does not exist there yet; nothing here implements it.

| Rust CLI command | .NET CLI at the pinned source |
| --- | --- |
| `compile`, `generate`, `config`, `validate`, `tool`, `dist`, `extension` | Present. Options and behavior differ; see `morphir <command> --help`. |
| `migrate` (IR v3 to v4) | Not in the .NET CLI. `morphir project migrate` and `morphir workspace migrate` there convert project configuration (`morphir.json` to TOML), not IR. |
| `ir` | Replaced by `morphir model` from 0.5.0-alpha.5: `morphir model verify` checks a model, and `morphir model convert` converts between a single file and a document tree, and writes compacted files. `morphir ir` is no longer a command. The Rust `ir migrate` (IR v3 to v4) and its storage options are not there. |
| `mck` | Delegated: `morphir mck ARGS` runs `morphir-mck ARGS` (found through `MORPHIR_MCK` or `PATH`). From `0.5.0-alpha.6`, the .NET MCK vNext runner is published on NuGet as `Morphir.Mck` (`dotnet tool install --global Morphir.Mck --prerelease`); legacy Rust IR/Workbench kits remain on the development Rust `morphir-mck` in finos/morphir. |
| `version` | Use `morphir --version` or `morphir info`. |
| `kb` | Not in the .NET CLI. Repository contributors use `morphir-dev kb` in finos/morphir. |
| `package`, `metadata`, `decoration`, `eval`, `itest`, `ui`, `desktop`, `playground`, `diagnostics`, `cache`, `schema`, `transform` | Not in the .NET CLI. |

Workflows on this site that use a command from the last row need the Rust CLI release they were written for.

## Using the Morphir CLI (.NET)

The sections below cover the current .NET Morphir CLI workflows (through `v0.5.0-alpha.6`). Full command references live on the
[morphir-dotnet documentation site](https://finos.github.io/morphir-dotnet/docs/cli/).

### Compiling with IR layouts and formats (`morphir compile`)

From `v0.5.0-alpha.6`, `morphir compile` composes **IR layout** (`single-file` or `document-tree`) with **IR format** (`json`, `yaml`, or `ion`):

```shell
# Single-file IR (default: JSON, formatVersion 4)
morphir compile --ir-layout single-file --ir-format json

# Document tree in canonical YAML (writes compile.dest/morphir-ir/manifest.yaml, module.yaml, *.type.yaml, *.value.yaml)
morphir compile --ir-layout document-tree --ir-format yaml

# Single-file or document tree in canonical Ion 1.0 text (supports IR 3, 3.0.0, 3.1.0, 4, and 4.0.0)
morphir compile --ir-layout document-tree --ir-format ion --ir-version 4

# Compile and generate in one step (built-in fsharp and csharp targets)
morphir compile --ir-layout document-tree --ir-format yaml --target csharp --generate-output generated
```

You can persist these defaults in `morphir.toml` under `[ir]`:

```toml
[ir]
format_version = 4
layout = "document-tree"   # "single-file" (default) or "document-tree"
format = "json"            # "json" (default), "yaml", or "ion"
```

Key rules:

- `document-tree` requires IR 3 or IR 4 (`1` and `2` are refused with `compile.unsupported_setting`).
- `ir.mode` (`classic` / `vfs`) is deprecated in favor of `ir.layout` (`single-file` / `document-tree`) and emits `compile.deprecated_setting`.
- With `json` or `yaml`, request an IR 3 document tree with `--ir-version 3` (the written tree files declare `"3.1.0"`). With `ion`, both `--ir-version 3` (writes `3.0.0`) and `--ir-version 3.1.0` (writes `3.1.0`) are accepted.
- Use `-o <directory>` to install the compiled file or tree directory outside `.morphir/out`.

See the [compile command reference](https://finos.github.io/morphir-dotnet/docs/cli/compile/).

### Generating code from JSON, YAML, or Ion (`morphir generate`)

`morphir generate` reads single files and document trees (plain or name-compacted) in JSON, YAML, or Ion:

```shell
# Read the latest compile output recorded in compile.json (JSON, YAML, or Ion; single-file or document-tree)
morphir generate --target csharp --output generated

# Generate from an explicit YAML single file or document tree
morphir generate --input morphir-ir.yaml --input-format yaml --target fsharp --output generated
morphir generate --input .morphir/out/compile.dest/morphir-ir --target csharp --output generated --option profile=functional
```

- `--input-format` accepts `auto` (default), `json`, `yaml`, or `ion`.
- Built-in targets `fsharp` and `csharp` produce identical output regardless of whether the input model was serialized as JSON, YAML, or Ion or stored as a single file or document tree.
- External MEP draft.2 backend extensions also consume JSON and YAML document trees through bounded multi-document sessions.

See the [generate command reference](https://finos.github.io/morphir-dotnet/docs/cli/generate/).

### Verifying and converting models (`morphir model`)

From `v0.5.0-alpha.5`, the `morphir model` command group replaces `morphir ir`:

```shell
# Validate a single IR JSON file or document tree against official IR schemas and readers
morphir model verify path/to/morphir-ir.json
morphir model verify path/to/morphir-ir-tree

# Convert between single-file and document-tree layouts (plain or name-compacted)
morphir model convert --input morphir-ir.json --output tree --layout=document-tree
morphir model convert --input tree --output copy.json --layout=single-file
morphir model convert --input morphir-ir.json --output compact-tree --layout=document-tree --compact
```

Diagnostic paths in `morphir model verify` follow RFC 9535 JSONPath syntax (e.g. `$["tx-id"]` for keys outside ASCII identifier shorthand). See [model verify](https://finos.github.io/morphir-dotnet/docs/cli/model-verify/) and [model convert](https://finos.github.io/morphir-dotnet/docs/cli/model-convert/).

### Running compatibility suites (`morphir mck` / `morphir-mck`)

From `v0.5.0-alpha.6`, install the .NET MCK vNext runner from NuGet as a global or local .NET tool:

```shell
dotnet tool install --global Morphir.Mck --prerelease
```

Once `morphir-mck` is on `PATH` (or configured via `MORPHIR_MCK`), invoke it directly or through `morphir mck`:

```shell
# Validate a .mck suite against the unified capability vocabulary
morphir mck check spec/mck/vnext --vocab spec/mck/capabilities.toml --json

# Render a self-contained HTML living specification from .mck files
morphir mck render spec/mck/vnext --output spec.html

# Inverted-control IR suite: prepare work items, run your language harness, verify observations
morphir mck prepare --kit spec/mck/vnext/ir/values.mck --claims claims.json --out work/
morphir mck verify --kit spec/mck/vnext/ir/values.mck --work work/ --report report.json

# Active execution for MEP extensions or Morphir runtimes via embedded drivers
morphir mck run --kit spec/mck/vnext/runtime/cli-compile.mck --target morphir --report report.json

# Overlay a compliance report onto the living specification HTML
morphir mck render spec/mck/vnext/runtime/cli-compile.mck --report report.json --output report.html
```

See the [morphir-mck reference](https://finos.github.io/morphir-dotnet/docs/cli/morphir-mck/) and [mck delegation reference](https://finos.github.io/morphir-dotnet/docs/cli/mck/).

---

### Suppress the banner (Rust CLI)

Help, `--version`, and running `morphir` without a command show a banner by
default. Use the global `--no-banner` flag to hide it, including with nested
command help:

```shell
morphir --no-banner --version
morphir mck --no-banner --help
```

Set `MORPHIR_NO_BANNER=true` to suppress it across invocations, or configure
the preference in `morphir.toml`:

```toml
[cli]
banner = false
```

The flag takes precedence over `MORPHIR_NO_BANNER`, which takes precedence
over configuration. The environment variable accepts `true` or `false`,
ignoring case and surrounding whitespace. `false` enables the banner even
when configuration disables it; an invalid value is ignored.

Configuration uses the normal machine, user, project, and local user override
layers, including YAML files. The standard environment spelling
`MORPHIR_CLI__BANNER=false` also works through that configuration layer.
If configuration cannot be discovered or loaded, or `cli.banner` is not a
boolean, the banner defaults to enabled. Help and version remain available
when a project's configuration is broken; `--no-banner` and
`MORPHIR_NO_BANNER` still work.

## Windows: enable long paths

A Morphir IR v4 document tree stores each type and value as its own file, nested under the package and module
names. Those paths get long, and Morphir writes them assuming long paths are available (a budget of 4000
characters, recorded in each distribution's manifest as `pathBudget`).

Windows can handle that, but **two separate switches** have to be turned on, and both are off by default. With
either one missing, checking out or building a document tree fails once a path passes 260 characters.

**1. Git.** Git for Windows ships with long paths disabled, independently of Windows itself:

```powershell
git config --global core.longpaths true
```

**2. Windows.** Set once per machine, from an administrator PowerShell, then sign out and back in:

```powershell
Set-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -Value 1
```

Windows 10 version 1607 and later support this. Older versions cannot enable it. The registry switch only
affects programs that declare themselves long-path aware; `morphir.exe` does so in releases after 0.4.0-alpha.5.

### If you cannot enable long paths

Some machines are locked down and the registry change is not available. For that situation the format defines a
portable profile: a distribution written with `pathBudget: 200` in its manifest shortens any filename that would
overflow and records the mapping inside the module, so the tree still reads correctly. The cost is that a
shortened filename no longer looks like the name it holds.

```json
{
  "formatVersion": 4,
  "distribution": "Library",
  "package": "my-org/my-project",
  "pathBudget": 200
}
```

The CLI cannot produce such a tree yet: `morphir ir migrate` always writes with the default budget, and the
manifest is part of its output, so editing the file afterward does not change the filenames already chosen. A
`--path-budget` writer option is tracked as follow-up work. Until it lands, the practical workaround on a
constrained machine is to keep document trees close to the filesystem root so the package's own nesting fits
within 260 characters.

Every tree records the `pathBudget` it was written with, so a tool can compare it with what your machine handles
and report a mismatch up front rather than failing file by file. That check is planned for `morphir doctor` and is
not in the CLI yet; until then, a tree written with the default budget may fail to check out on a machine without
long paths enabled.

## Command overview (Rust CLI)

The deleted Rust CLI included:

| Command | Purpose |
| --- | --- |
| `morphir compile` | Compile source to Morphir IR |
| `morphir generate` | Generate code from Morphir IR |
| `morphir config` | Inspect effective configuration |
| `morphir tool` | Manage Morphir tools |
| `morphir dist` | Manage Morphir distributions |
| `morphir extension` | Manage Morphir extensions |
| `morphir schema` | Generate JSON Schema for Morphir IR |
| `morphir version` | Print version information |

In the Rust CLI, `morphir --help` listed the commands and `--help-all` showed the experimental ones.

## Native Elm provider (`morphir-elm-native`)

`morphir compile` selects the frontend that compiles a language through the
`--extension` flag. This Rust CLI defaults to the legacy `morphir-elm`
JavaScript extension that ships from
[finos/morphir-elm](https://github.com/finos/morphir-elm) and produces both
types and values. This repository also ships an experimental, built-in native
Elm frontend, `morphir-elm-native`, written in Rust.

From 0.5.0, the JavaScript extension is named `morphir-elm-classic`, short id
`elm-classic`, and uses `extension/elm-classic/v*` release tags. The pinned
`extension/elm/v0.4.1` release retains its original id and executable names.
The new `morphir-elm` is a MoonBit Wasm extension, first released as
`extension/elm/v0.5.0-preview.1`, using MEP `0.2.0-draft.1` and the
`morphir-bytes-v1` ABI. It does not yet support package dependencies.
The JavaScript provider references below describe the legacy release.

Select the native provider explicitly. A project that always wants it names it in
`morphir.toml`, under `[frontend.elm]`, the frontend's language-specific
table:

```toml
[frontend]
language = "elm"

[frontend.elm]
extension = "morphir-elm-native"
```

`morphir compile` then uses the native provider with no flag. The same key is
valid under any `[frontend.<language>]` table, because a provider belongs to a
language.

The `--extension` flag selects a provider for one run, and overrides the
configured one:

```sh
morphir compile --extension morphir-elm-native

morphir compile --input Example.elm --extension morphir-elm-native
```

The order of precedence is `--extension`, then
`[frontend.<language>] extension`, then the language's default provider. A
configured id that does not provide the language fails the run and says so. A
value that is not a usable extension id — blank, of the wrong type, or
malformed — is a configuration error naming `frontend.<language>.extension`,
unless `--extension` is given. When it is, the flag's provider is used and the
broken value is ignored, with a warning on stderr that names the key and says
what was wrong with it. Other configuration errors, such as an ambiguous
`[frontend.<language>]` table from two spellings that differ only in case,
still fail the run whether or not `--extension` was given: only a malformed
`extension` value is excused by the flag.

The key applies to a whole-project compile, and to a single-file compile that
loaded a configuration through `--config` or `--project`; a single-file compile
with neither flag uses the default provider. The Morphir Playground and
`morphir ui` read it too, from the workspace they were launched in, so a
browser compile uses the same provider the command line does.

`morphir-elm-native` is **types-only today**: it compiles type declarations
and signatures but not value bodies. The legacy JavaScript `morphir-elm` remains
this Rust CLI's default and compiles values, so keep
using it for production Elm workflows.

### Choosing the Elm prelude

The prelude is the set of implicit imports and SDK module aliases every Elm
module is compiled against. `morphir-elm-native` uses `elm-core` unless the
project asks for something else. Name the prelude in `morphir.toml` under
`[frontend.elm]`, the frontend's language-specific table, in one of three
forms.

The default prelude, which resolves `Int`, `String`, `List` and the rest of
the Elm core types:

```toml
[frontend.elm]
prelude = "elm-core"
```

No prelude at all, so only names a module declares or imports itself are in
scope:

```toml
[frontend.elm]
prelude = "none"
```

Or a prelude the project describes itself, as a table with the same fields a
prelude file uses (`id`, `implicit_import`, `module_alias`, and `package`):

```toml
[frontend.elm.prelude]
id = "acme-std"

[[frontend.elm.prelude.implicit_import]]
module = "Acme.Std.Basics"
exposing = ["Int", "String"]

[[frontend.elm.prelude.module_alias]]
source = "Core"
target = "Acme.Std.Core"
```

The key travels to the provider as the `elmPrelude` compile option, so it
applies to the native provider and is ignored by the JavaScript `morphir-elm`
extension. It applies to a whole-project compile, and to a single-file compile
that loaded a configuration through `--config` or `--project`; a single-file
compile with neither flag uses the default prelude. Changing the prelude
invalidates the incremental compile cache, so the next run compiles every
module again. A value that is neither a name nor a table fails the run and
names `frontend.elm.prelude`.

### Matching morphir-elm, or not

`morphir-elm-native` writes a document that is meant to be interchangeable with
the one `morphir-elm` writes, but in two places the compatible answer is not the
better one. Each of those is a mode you choose, rather than a decision buried in
the frontend.

`doc_comments` decides what a `{-| ... -}` comment becomes in the IR. The
default, `morphir-elm`, reproduces morphir-elm byte for byte: the delimiters
come off and every other character — leading spaces, interior and trailing
newlines — stays. `trimmed` removes the surrounding whitespace instead. The
compatible mode is the default because a doc's text is data a consumer may
already be matching on.

`ordering` decides the order modules, types and constructors appear in. The
default, `source`, is the order the Elm declares them: a reader comparing a
document with the source finds them in the same place, and a diff between two
versions shows the edit rather than a reshuffle. `morphir-elm` sorts them the
way morphir-elm's `Dict`s do, on the words a name splits into. Here the better
answer is the default, because the order is not data anyone matches on. Record
fields and constructor arguments are unaffected either way: they are positional
in morphir-elm too.

```toml
[frontend.elm]
doc_comments = "morphir-elm"
ordering = "source"
```

Three surfaces set each key, in this order of precedence:

```sh
# 1. the flag, for one run
morphir compile --elm-ordering morphir-elm --elm-doc-comments trimmed

# 2. the environment, for a shell or a CI job
MORPHIR_FRONTEND__ELM__ORDERING=morphir-elm morphir compile

# 3. morphir.toml, morphir.yaml or a user override, for a project
```

The environment variable is an ordinary configuration layer that the loader
merges over the files, which is why the key is spelled `doc_comments` rather
than `docComments`: the environment mapping lower-cases each segment and keeps
single underscores, so snake_case is the one spelling all three surfaces share.

Both keys travel to the provider as compile options (`elmDocComments` and
`elmOrdering`), so they apply to the native provider and are ignored by the
JavaScript `morphir-elm` extension. Each mode is part of the compile context,
so changing one invalidates the incremental compile cache and the next run
compiles every module again.

Unlike `prelude` and `extension`, the modes apply to a standalone single-file
compile as well — one given neither `--config` nor `--project`. There is no
configuration file on such a run, so the flag and the environment variable are
the only surfaces, and both work. The file keys keep their documented
behaviour: a standalone compile still uses the default provider and the default
prelude.

A value that is not one of the modes fails the run and names the key, unless
the matching flag was given — then the flag's mode is used and the broken value
is ignored, exactly as `extension` behaves. That warning goes to stderr, and to
the `diagnostics` of `--json` and `--json-lines` output, so a client reading the
result envelope sees it too.

## Gleam support

This Rust CLI does not compile or generate Gleam. Gleam support is in
[finos/morphir-gleam](https://github.com/finos/morphir-gleam). That repository
releases the Gleam extension for the MoonBit Morphir CLI,
[finos/morphir-moonbit](https://github.com/finos/morphir-moonbit). Use the
MoonBit CLI for Gleam projects.

The only built-in provider in this Rust CLI is `morphir-elm-native`. You must
select it explicitly. `morphir generate` uses only installed extensions.

## Incremental compile cache

Frontends that advertise the `incremental` capability, including
`morphir-elm-native`, can reuse work from a previous compile instead of
recompiling every module. The cache lives under
`<workspace>/.morphir/cache/compile/<extension>/<package>/`, as a manifest
file plus one file per cached module.

A module is reused when its source digest and the interface digests of every
module it depends on match the cached baseline; otherwise it is recompiled.
Reuse never causes a failure: a missing, unreadable, or corrupt cache entry is
treated as no baseline for that module rather than an error, and cache writes
are atomic so an interrupted run cannot leave a half-written entry behind.

A partial failure (one or more modules fail or are blocked by a failed
dependency) still exits with status 1, leaves the previously installed
`morphir-ir.json` untouched, and updates the cache only for modules that
compiled successfully; failed and blocked modules keep their last good cache
entry.

Pass `--no-cache` to skip reading and writing the cache and force a full
recompile:

```sh
morphir compile --extension morphir-elm-native --no-cache
```

Only providers that advertise `incremental` use the cache at all; other
extensions ignore `--no-cache` and always compile fully.

## Build from source

Build the Morphir CLI in [finos/morphir-dotnet](https://github.com/finos/morphir-dotnet). The Rust CLI's source
is no longer in finos/morphir; it is in the repository history before 10 November 2026 and in the
`v0.4.0-beta.12` tag.

## Install an unsigned developer Desktop

Contributors can build and install Morphir Desktop without Apple, Windows, notarization, TUF, or
network credentials. From a `morphir-ui` checkout, run:

```shell
bun run --cwd apps/morphir-desktop package:developer
```

The portable package is written beneath `apps/morphir-desktop/release/`. Choose the host package
that the CLI can launch directly: `.zip` on Windows or macOS, and `.tar.gz` or `.AppImage` on
Linux. Read the exact version from `apps/morphir-desktop/package.json`, then install it explicitly:

```shell
morphir tool install desktop \
  --source <path-to-portable-package> \
  --channel developer \
  --version 0.1.0
```

`developer` is a local, unsigned trust policy. The CLI still hashes the source, applies package
size and safe-extraction limits, installs into the content-addressed store in Morphir Home, and
atomically records the exact version, digest, platform, launch path, and rollback state. It never
uses this policy for stable, preview, or developer-insider acquisition.

Inspect and maintain the installation with the same verified lifecycle used by later release
channels:

```shell
morphir tool list
morphir tool list --json
morphir tool update desktop --source <new-package> --channel developer --version <version>
morphir tool repair desktop --source <original-package>
morphir tool rollback desktop
morphir tool uninstall desktop
```

Repair requires the exact original package bytes. Uninstall removes the active selection and its
lock; content-addressed package bytes remain cache-owned and can be reclaimed with
`morphir cache clean`.

### Launch the installed Desktop

```shell
morphir desktop --offline --wait <workspace-directory-or-morphir-ir.json>
```

The CLI verifies the installed files, opens the selected workspace, and reports Desktop readiness.
`--wait` keeps the command running until Desktop closes and returns its exit status. Without it,
the CLI returns after startup. Logs beneath Morphir Home record the same launch ID. Desktop
records the CLI operation ID as its parent operation ID. The installed app does not need the
original ZIP or a source checkout.

The developer workflow requires the explicit local installation above. `--offline` never downloads
a missing release; it reports the installation command instead.

### Desktop installation paths on Windows

Desktop packages declare `longPathAware` for filesystem access. Electron's Chromium runtime still
uses a [fixed-size buffer for its own executable path](https://github.com/chromium/chromium/blob/main/base/base_paths_win.cc).
When that path reaches 260 UTF-16 code units, the CLI asks Windows for an existing short filename
and verifies that it resolves to the same installed executable before launching it. Package
verification remains unchanged; the CLI does not create aliases or change Windows settings.

If the volume has no usable short filename, the CLI reports the limit before starting Desktop.
Choose a shorter `MORPHIR_HOME` and install the package there, for example in PowerShell:

```powershell
$env:MORPHIR_HOME = 'C:\MorphirHome'
morphir tool install desktop --source <path-to-package.zip> --channel developer --version 0.1.0
morphir desktop --offline --wait <workspace-directory>
```

This selects a separate Home; it does not move or delete an existing installation. Keep the same
`MORPHIR_HOME` value for subsequent commands. Windows long-path support must still be enabled for
deep project files as described above.

### Run the developer Desktop demo

From an initialized checkout with Rust, Bun and native build tools installed:

```shell
mise run demo:desktop
```

This builds the CLI and an unsigned Desktop archive for the current platform, copies the Insight
sample model, and installs Desktop into a fresh temporary Morphir Home. Build and dependency
installation steps may use the network. No existing Morphir installation is changed.

The task opens the installed application with `--offline --wait`. Open **IR Explorer**, select
`applyLambda` and inspect
its Insight and XRay views, then close the window. The task moves the original archive aside and
opens Desktop again offline. Close the second window to finish. Failed build, install or launch
commands stop the task and return their nonzero exit code.

The printed demo directory retains the copied CLI, sample model, installed files, logs and the
archive as `package.saved`. The task runs the installed CLI outside the checkout. It does not
disable networking or make the source checkout unreadable, so this is not an OS-isolation test.
Windows app-data and Linux XDG config directories are also redirected into the demo directory;
macOS may still use Electron's normal OS profile location.

To build and install without opening a window, or run the orchestration tests without building:

```shell
mise run demo:desktop -- --prepare-only
mise run test:desktop-demo
```

## Related tooling

| Tool | Repository | Use when |
| --- | --- | --- |
| **morphir-elm** | [finos/morphir-elm](https://github.com/finos/morphir-elm) | Production Elm authoring, visualization, and mature backends |
| **Morphir Go CLI** | [finos/morphir-go](https://github.com/finos/morphir-go) | Go-based CLI, WIT pipeline, Go code generation |
| **Morphir UI** | [finos/morphir-ui](https://github.com/finos/morphir-ui) | User-interface development for Morphir |

For stable production workflows today, continue using [morphir-elm](installation.md) unless your project specifically targets the Rust or Go CLIs.
