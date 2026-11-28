# MCK vNext Embedded Driver Scripts (`0.1.0-preview.1`)

Reusable protocol and runtime driver scripts live here and are hashed into the kit digest alongside `.mck` case files and fixtures. Each driver exports `run(ctx)` and executes inside the `.NET` runner's sandboxed embedded scripting engine (`Morphir.Conformance`).

## Bounded Host Primitives (`ctx`)

Driver scripts have **zero ambient access** to the filesystem, environment variables, network, or `#!expect` data. All side effects pass through six bounded namespaces:

| Namespace | Operations | Security / Integrity Boundary |
| --- | --- | --- |
| `ctx.meta` / `ctx.kit` | `ctx.meta` (parsed `#!meta` object), `ctx.kit.materializeInputs(destDir)` | Never exposes `#!expect` blocks or expected fixture paths. |
| `ctx.sandbox` | `create()`, `path(rel)`, `readBytes(rel)`, `writeBytes(rel, bytes)`, `treeDigest(rel)` | Confined workspace; rejects `..` traversal and symlink escapes. |
| `ctx.process` | `spawn(exe, args, { cwd, timeoutMs, maxStderrBytes })` → `writeLine`/`readLine`, `writeFrame`/`readFrame`, `writeBytes`/`readBytes`, `kill()`, `waitExit()` | Explicit executable, no shell, cleared env allow-list, OS job/process-group cleanup on timeout or failure. |
| `ctx.mep` | `connect(target, { timeoutMs })` → `request(method, params)`, `notify(method, params)`, `close({ graceMs })` | Content-Length framed JSON-RPC 2.0 over `ctx.process` (or in-process `WasmChannel` when `target.kind === "wasm-module"`). |
| `ctx.target` | `{ kind: "executable" \| "wasm-module", path, args }` | Always caller-selected via `--target` or `--wasm`; never discovered from `PATH`. |
| `ctx.observe` / `ctx.actual` | `ctx.observe(name, value)`, `ctx.actual.writeBytes(relPath, bytes)`, `ctx.actual.writeText(relPath, text)` | Writes raw observations and actual artifacts for independent `morphir mck verify`. |

## Available Drivers

- [`mep-compile.js`](mep-compile.js) — Drives an MEP extension through `describe`, `initialize`, `morphir.frontend.compileModel`, `shutdown`, and `exit`, writing the observed model bytes to `actual/ir.json`.
- [`cli-compile.js`](cli-compile.js) — Stages case inputs into an isolated project directory, runs `<target> compile --project <dir> --json`, records the completed JSON-Lines report, and copies the generated IR to `actual/ir.json`.
