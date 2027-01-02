# AGENTS

.NET HTTP server and CLI client for synchronizing TRaSH Guides to Sonarr/Radarr. Mainline branch:
`master`.

## Linear

- Issue prefix: `REC-` (e.g. REC-74 is Linear; #74 is GitHub)
- Issue statuses: Backlog, Todo, In Progress, Done, Canceled, Duplicate
- Project statuses: Backlog, Planned, In Progress, Completed, Canceled
- Labels: Bug, Tech Debt, Documentation, Templates, Blocked By Trash Guides

Issue lifecycle:

- MUST transition to "In Progress" when starting work
- MUST transition to "Done" after the final commit lands
- MUST check comments when reading issue details

Project lifecycle:

- MUST transition to "In Progress" when starting work on any issue in the project
- MUST transition to "Completed" when all issues are done
- SHOULD transition to "Canceled" if the project is abandoned

Scope separation:

- Linear tracks work items and progress; the repo tracks design knowledge, each rule in the file
  that owns its topic (`docs/architecture/`, a guideline, a doc comment, a skill). A record in
  `docs/decisions/` holds only choices that meet the `decisions` skill's criteria. MUST NOT
  duplicate between them.
- Issues specify user-visible behavior and scope. MUST NOT prescribe implementation details or
  artifacts, including ADRs; those emerge during the work.
- Linear project descriptions SHOULD link to relevant ADRs and architecture docs.
- MUST NOT put design rationale, decision records, or living design reference into Linear.
- Every record in `docs/decisions/` is in force. When a task conflicts with one, MUST stop and ask
  whether the task or the record changes; state the record's reason and whether the premises it
  rests on still hold, with evidence.

## GitHub

- Renovate PRs come from the `renova-chan[bot]` app (`gh` shows `app/renova-chan`; filter with
  `--author app/renova-chan`). Older PRs came from `renovate[bot]`.
- Before opening a pull request or GitHub issue, MUST read `CONTRIBUTING.md`.

Text for pull requests, issues, and comments:

- MUST show the user the exact text and get approval before publishing it. Without a person to
  approve it, stop.
- Lead with the point, in plain words. Include only what the reader needs to decide or act; cut
  repeated context and closing summaries.
- State as fact only what you verified in code, logs, or a reproduction; mark anything else as
  unverified.

## Agents

MUST use the `trash-guides` subagent for any question about TRaSH Guides content (custom formats,
quality profiles, naming, quality sizes, trash_ids). NEVER use `explore` for guides research.

## Skills

MUST load a skill whose description matches the task before acting on that task; a skill loaded in
parallel with the action arrives too late.

## Project Context

Projects: `Recyclarr.Server` (HTTP API via FastEndpoints) -> `Recyclarr.Core` (logic; `Pipelines/`,
`Sync/`, `TrashGuide/`, `ServarrApi/`, `Config/`, `SyncState/` folders) ->
`Recyclarr.Api.{Sonarr,Radarr}` (hand-written Refit contracts; model only used fields, no enums,
every DTO derives from `ExtensibleResource`; see ADR-006). `Recyclarr.Cli` (HTTP client of the
server) -> `Recyclarr.Client` (Refitter-generated typed client from the server's OpenAPI spec) and
`Recyclarr.Platform` (process and environment primitives only, also referenced by Core; ADR-020).
The CLI MUST NOT reference Core. Solution is SLNX (`Recyclarr.slnx`), not SLN.

- DI: Autofac. Every library gets its own Autofac Module to keep registration modular.
- Config: YAML with JSON Schema validation (see YAML Schema Maintenance)
- Testing: TUnit + NSubstitute + parallel execution
- CLI framework: `Spectre.Console`. Dotnet tools in `.config/dotnet-tools.json`.

## Code Review Comments

The `// CodeReview:` marker flags questions or concerns for review before commit. A pre-commit hook
prevents accidental commits containing these markers.

Lifecycle:

1. Human adds `// CodeReview: <question>` during implementation
2. Agents MUST stop and present each unresolved CodeReview comment to the user before declaring work
   complete
3. Resolution: either address the concern (refactor, add context) or the user explicitly dismisses
   it
4. Remove the marker only after resolution; NEVER silently delete

When running `pre-commit run` mid-development (before commit), pass `SKIP=no-review-markers` to
suppress the hook: `SKIP=no-review-markers pre-commit run --files <files>`

## Coding Standards & Development Requirements

- Build-enforced C# styles live in `.editorconfig`; follow them rather than documenting alternate
  styles here.
- Use dependency injection for service collaborators and resource-owning dependencies. Construct
  values and domain objects locally; perform service construction in Autofac modules, composition
  roots, or explicit factories. Concrete implementations may be injected directly. Search existing
  registrations before adding new ones.
- .NET 11.0 (C# 15) + nullable reference types
- Zero warnings/analysis issues — treat warnings as errors
- Code and tests MUST behave identically on Linux, macOS, and Windows. Never assume the host
  platform's conventions; use .NET platform abstractions or compare in a platform-neutral form.
- Use enums for closed labels or states. Use polymorphism when variants own distinct behavior or
  implementations must be substitutable or extensible.
- Avoid interface pollution. Add interfaces for architectural boundaries, multiple implementations
  or decorators, or test substitution; do not create one for every service by default.
- When registering types as themselves in Autofac, `RegisterType<>()` already registers "as self",
  so don't use `.AsSelf()`; it is redundant.
- Parallel callers: any state reachable from more than one request, job, or thread (singletons,
  static fields, caches, database rows) gets parallel callers. Choose the simplest safe design:
  - Prefer no shared mutable state: share immutable data freely; give each caller its own mutable
    data. When a singleton needs locks only for per-caller data, shorten its lifetime instead.
  - Otherwise make each check and the change it depends on one atomic step: a single atomic
    operation (one SQL statement, `Interlocked`, `ConcurrentDictionary.GetOrAdd`) for one value, a
    lock when several values change together.
  - State the chosen design in the type's documentation.

### Code Idioms

- Extension members via `extension` blocks in a top-level nongeneric `static class`
  - NEVER use `this` parameter syntax for new extension methods
- Use `[GeneratedRegex]` on `static partial` properties for compile-time constant patterns. Use
  normal `Regex` APIs when patterns are supplied at runtime.
- Use `internal` unless another assembly must reference the type; `public` establishes an assembly
  contract. Concrete implementations of public interfaces should remain `internal` when consumers
  resolve them through DI.
- Use records for value-oriented data and favor immutable state. `IReadOnlyCollection` and
  `IReadOnlyDictionary` restrict mutation only through that reference; use immutable collections
  when a stable snapshot is required.
  - Assign collection inputs directly (`Items = items`); do not copy them (`ToList().AsReadOnly()`)
    to guard internal callers. Defensive copies belong only where untrusted callers cross a trust
    boundary.
- Record shape: a record is either fully positional or declares no primary constructor.
  - Positional records may add methods and computed get-only properties; computed properties only
    when never serialized.
  - Base records declare no primary constructor. A derived record may be positional only when its
    base has no stored properties; otherwise it uses `required` properties.
  - A record read from JSON is positional only when every field is always present and its options
    set `RespectRequiredConstructorParameters`. Otherwise it declares properties: `required` for
    always-present fields, plain for optional ones. The build flags a missing `required` (CS8618); a
    nullable parameter without a default fails only when written JSON omits it on read-back.
- Mark the base of a fixed variant set `closed` so `switch` expressions over it are exhaustive
  without a `_ => throw` arm. Use a `union` instead when the cases are unrelated existing types
  rather than subtypes of a base you own.
- JSON serialization: configure naming policy, converters, and style via `JsonSerializerOptions` (or
  source-generated `JsonSerializerContext`). Check for existing options before creating new
  instances. Reserve per-property attributes (`[JsonPropertyName]`, etc.) for exceptions to the
  convention.
- Suppress warnings at the narrowest practical scope and include a justification. Use
  `[SuppressMessage]` for symbol-scoped analyzer findings and `#pragma warning` for unavoidable
  line- or region-scoped compiler diagnostics.
- LINQ method syntax is the repository convention; NEVER use query syntax (`from`/`where`/`select`).
  Use LINQ for declarative transformations and loops for mutation, early exits, stateful logic, or
  measured hot paths.
- Named arguments for boolean literals: `new Options(SendInfo: false, SendEmpty: true)`. Also use
  named arguments for consecutive same-type parameters to clarify intent.
- Filesystem operations: use `IDirectoryInfo`/`IFileInfo` extension methods (`.File()`,
  `.SubDirectory()`, `.IsAncestorOf()`) over raw `IFileSystem` access (`fs.Path.Combine`,
  `fs.FileInfo.New`). The extensions handle path joining idiomatically and keep `IFileSystem` out of
  method signatures.
- Use `Task` by default. Use `ValueTask` for required interface contracts or when measurement shows
  an allocation-sensitive path usually completes synchronously.
- Accept and propagate `CancellationToken` for cancellable async or long-running work; name it `ct`.

### IDE-Only Review

Build success does not cover all IDE inspections. Before completing C# changes, review changed code:

- Remove redundant namespace/type qualifiers when the shorter name resolves to the same symbol.
- Omit optional arguments equal to their declared defaults when overload resolution is unchanged.
- Use direct access when annotations or flow establish a non-null receiver, including after
  `Should().NotBeNull()`. Keep `?.` for genuinely nullable receivers and validate untrusted inputs.

### Comments

- Avoid null-suppression (`!`). When an adjacent runtime guard establishes non-null but flow
  analysis cannot cross a third-party callback, prefer a documented `!` over an unreachable
  defensive throw (for example, `// non-null: guarded above`).
- NEVER commit commented-out code.

#### Documentation Syntax

- Write type and member documentation as XML doc comments: `<summary>`, plus `<remarks>` when more
  explanation is needed. Do not add `<param>`, `<returns>`, `<value>`, or `<exception>` boilerplate.
- Reference shared documentation with `<inheritdoc/>` or `<see cref="..."/>` instead of copying it.

## Backward Compatibility

- **CODE**: No backward compatibility required - refactor freely
- **USER DATA**: Mandatory backward compatibility - User-observable things like YAML configs and
  settings files must remain functional.
- DEPRECATIONS: Removed or deprecated features need helpful user-facing diagnostics. Look at
  existing patterns in the code base for this BEFORE you make a modification. Follow these existing
  patterns.
  - The next major version removes every deprecation. When deprecating anything users or API clients
    rely on, MUST create a Linear issue for its removal as a sub-issue of that version's tracker
    (e.g. REC-239 for v10). Create the tracker first when that version has none.
- **EXCEPTION**: Backward compatibility *NOT REQUIRED* if modifying unreleased functionality (use
  git logs since latest tag to determine)

## Delivery

`master` MUST stay releasable at every commit: everything a release lets users reach is complete.

## YAML Schema Maintenance

The JSON schemas in `schemas/` are the single source of truth for the structure and validation of
`recyclarr.yml`, `settings.yml`, and `cli.yml`. When adding, removing, or renaming properties,
changing types, defaults, or constraints, or modifying enum values, you MUST update the relevant
schema in `schemas/` alongside the code change. Consult the schemas directly when you need to
understand or generate valid YAML; there is no separate reference document to keep in sync.

## Sync Philosophy

All sync operations must be deterministic.

**Independent operations** (Quality Profiles, Quality Sizes, Media Naming, Media Management):

- Items sync independently; partial sync within an operation is acceptable
- Invalid items are skipped with errors; valid items proceed

**Dependent operations** (Custom Formats):

- All items must sync or the entire operation fails
- Failure cascades to skip dependent operations (CF failure → QP skipped)
- Rationale: QP scoring requires complete CF data; partial CFs cause silent mis-scoring

Pipelines report skips and failures as typed outcomes and statuses, never diagnostic messages
(ADR-015).

## YAML Error Handling

Two layers translate YamlDotNet failures into user-facing messages. Both produce the same enriched
exception type (`ConfigParsingException`); they differ in where translation happens.

- Can deserialization continue? → **Deprecation system** (`DeprecatedPropertyInspector` via
  `IYamlBehavior`). Skips the property, collects a warning, config loads normally.
- Did deserialization fail? → **YamlBehavior handlers + catch-site fallback**. Handlers inside the
  YamlDotNet pipeline (`INodeDeserializer`) catch structural mismatches where property/node context
  is needed. `ConfigParser` catch block is the final fallback.

Key constraint: YamlDotNet exceptions often lack property names or contain C# type names instead of
YAML names. Handlers that need property context MUST operate inside the pipeline, not post-hoc.

## Console and Logging Output

- Server: logs only through `ILogger` to its log files. Deprecations are logged as warnings at
  startup (ADR-019).
- CLI: writes no log files (ADR-022). Without `--log`, `IAnsiConsole` shows output and `ILogger` is
  silent; with `--log [level]`, `ILogger` writes to the console and `IAnsiConsole` is hidden. CLI
  commands MUST send user-visible information to both channels:

```csharp
console.WriteLine(message);
log.Information(message);
```

- NEVER use `Console.WriteLine`. Exception: the ephemeral server's `READY:{port}` stdout handshake
  (ADR-010).
- Secrets (API keys, passwords, session tokens) MUST NOT reach logs, exception messages, or response
  bodies. Before logging a value a client controls, escape control characters and cap its length.

## Repository Structure

- `src/`: All C# source code
- `tests/`: All C# unit and integration tests
- `ci/`: Scripts and utilities for GitHub workflows; a script serving one composite action lives
  beside its `action.yml` instead
- `.github/`: GitHub actions and workflows
- `scripts/`: Convenience scripts
- `charts/`: Helm chart. MUST read `charts/AGENTS.md` before changing the chart or reviewing a
  change to it.
- `docs/`: Documentation
  - `architecture/`: Current system design (what is)
  - `decisions/`: MADR-based decision records
    - `architecture/`: Technical implementation decisions (ADRs)
    - `product/`: Strategic and upstream-driven decisions (PDRs)
  - `reference/`: External reference materials (Discord summaries, upstream docs)
- `http/`: httpyac requests against the server API
- `schemas/`: JSON Schemas for `recyclarr.yml`, `settings.yml` (server), and `cli.yml` (CLI)
- `web/`: Web UI and its Storybook component catalog. MUST read `web/AGENTS.md` before working
  there; it owns web checks, formatting, and design-system rules. The .NET rules in this file
  (`dotnet test`, E2E, smoke test, CSharpier) do not apply to `web/`.
- `Directory.Packages.props`: NuGet central package management

## Tooling Requirements

- CSharpier is the only C# formatter; do not format code with `dotnet format` or other tools.
  `dotnet format analyzers` may apply analyzer code fixes.
- MUST run `pre-commit run --files <file1> <file2> ...` for all changes, after the last edit. It
  runs CSharpier; do not run CSharpier separately.
- Gitignore: add a pattern only for output this repository's tools produce; OS and editor files
  belong in each developer's global excludes. Ignore by file pattern (`*.pyc`). Use a directory
  pattern only when its contents share file types with tracked files (`obj/` holds `.json` and
  `.props`).

### Projects and Packages

- Edit `*.csproj`, `*.props`, and `*.slnx` by hand, including package references. Use the dotnet CLI
  to look up versions (`dotnet package search <id> --exact-match`, plus `--prerelease` when the
  current version is a prerelease), audit packages (`dotnet list package --outdated`), and generate
  output: `dotnet new`, `dotnet tool`, `dotnet ef migrations add`.
- Central package management: `Directory.Packages.props` contains versions only. Private packages
  MUST have matching `PackageReference Update` entries in `Directory.Build.targets`; keep both files
  synchronized when adding, renaming, removing, or changing package privacy.
- `Recyclarr.slnx` layout: non-test projects at the solution root, test projects in `/test/`, and
  repository configuration files (`*.props`, `.editorconfig`, tool configs) in `/_props/`.
- `InternalsVisibleTo` is granted convention-wide by `Directory.Build.props`. MUST NOT add it to an
  individual csproj; name the consuming project to match the convention, or extend the convention.

### Scripts (`scripts/`)

- `coverage.py`: Run tests with coverage (`--run`) and query results (`files`, `uncovered`,
  `lowest`)
- `docker-recyclarr.sh`: Run Recyclarr in container; auto-starts dependent services via
  `mise run services`
- `query_issues.py`: Query CodeQL alerts from the GitHub code scanning API
  - Flags: `-p <path>`, `-r <rule>`, `-s <severity>` (default: warning), `-b <branch>`
- `sandbox-server.sh` (`mise run sandbox`): Server isolated from `mise run dev` (Local Processes)
- `record-demo.sh` (`mise run demo`): Re-record the README demo from
  `.github/assets/sync-preview.tape`

## Verification

Test conventions live in the `testing` skill.

- Run `dotnet test` at solution level; it excludes E2E tests. Use `dotnet build --no-incremental`
  for a clean rebuild.
- E2E: MUST run `./scripts/run-e2e-tests.sh`, never `dotnet test`. Search its log with `rg`.

### Local Processes

`mise run dev` starts the shared `compose.yaml` services plus the current checkout's server and web
dev server as mise daemons, then prints their URLs; `mise run dev:stop` stops them. Each linked
worktree runs its own copy on its own ports and data, so parallel worktrees never collide (layout in
`.config/mise/conf.d/dev.toml`). Read their output with `mise daemons logs <server|web> -n 100`.

- Dev servers of any checkout, including the main one, are free to use, restart
  (`mise daemons restart <name>`), or stop. Restart one running stale code or config instead of
  working around it. Stop a foreign process holding a needed port with `fuser -k -TERM <port>/tcp`.
- The server's own port serves the web UI from its last build, not current source. Run
  `mise run dev:restart` to rebuild it and restart both servers; it also covers branch switches.
- Dev servers outlive the session; run `mise run dev:stop` in that checkout when done.
- Start the compose services with `mise run services` or `mise run dev`, never `docker compose up`
  in a worktree: that recreates the shared containers with mounts into the worktree.
- Checks that change server state (httpyac, CLI smoke tests): run `mise run sandbox`, a throwaway
  server with a fresh database (`--web` adds a web dev server). It prints `RECYCLARR_SERVER_URL` and
  the management URL. Set that variable for CLI runs; pass both URLs to httpyac as
  `--var baseUrl=<url> --var managementUrl=<url>`.
- Storybook: runs apart from `mise run dev`; start, restart, and leave it running per
  `web/AGENTS.md`.

Run other long-lived processes (server, `dotnet watch`) as background shell tasks; read their output
there and stop them through the same tool when done. NEVER use `pkill -f`; it can match and kill
your own shell.

### Smoke Test

Before reporting a `feat`, `fix`, `perf`, or `src/` refactor complete, MUST run E2E tests and the
smoke test from the `testing` skill unprompted.

### Acceptance Audits

These rules override the global audit triggers.

- Skip the audit when every change stays out of shipped artifacts (dev tasks, `scripts/`, agent
  instructions and skills, contributor docs) and running the changed workflow worked.
- Always audit changes to authentication and secret handling; persisted data (migrations, loading
  user YAML and settings); state that parallel requests or jobs share; the public API or its OpenAPI
  spec; and release or CI workflows.

## Commits and Changelog

Load the `commit-conventions` skill before choosing a commit type or scope.

MUST NOT edit `CHANGELOG.md` or mention it in plans, except to correct a release pull request or add
to a recovered release. The Prepare Release workflow writes each release's entries from its commits,
by the rules in `.github/actions/write-changelog/instructions.md`. When a commit changes something
users notice, its message MUST say what they will notice, whatever the commit type.

MUST NOT read the whole `CHANGELOG.md`; the file is massive. The newest release is at the top.
