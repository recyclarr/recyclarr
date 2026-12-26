---
name: testing
description: >-
  Use before planning or performing work that requires tests, and when
  writing, editing, refactoring, or debugging tests anywhere under `tests/**`
  (unit, integration, or end-to-end); authoring TUnit test
  classes (`*Test`, `*IntegrationTest`); using NSubstitute mocks
  or AwesomeAssertions; working with
  `CliIntegrationFixture`, `IntegrationTestFixture`, `MockFileSystem`,
  `TestableLogger`, `TestAnsiConsole`, or `New*` factory helpers; adding or
  updating E2E fixtures under `tests/Recyclarr.EndToEndTests/Fixtures/`
  (`recyclarr.yml`, `settings.yml`, `custom-formats-*`,
  `trash-guides*/`); running `run-e2e-tests.sh` or
  `scripts/coverage.py`; running the pre-completion smoke test; investigating flaky tests, coverage gaps, or
  Testcontainers setup. Triggers on phrases like "write a test", "fix this
  test", "improve coverage", "add an E2E case", "mock this dependency", or
  any edit to `*.Tests.csproj` or files under `tests/**`. Covers .NET tests only;
  `web/` story tests belong to the `web-ui` skill.
---

# Testing Patterns and Infrastructure

Web UI tests under `web/` are Storybook story tests; the `web-ui` skill owns how to write and run
them, and nothing below applies to them.

## Technical Stack

- TUnit test framework, run by Microsoft.Testing.Platform (`global.json`); its assertions are not
  used
- NSubstitute for mocking
- AwesomeAssertions for fluent assertions (NOT FluentAssertions)

## Test Pyramid

- **E2E**: Critical user workflows against real services (Testcontainers)
- **Integration**: Complete workflows with mocked externals (Git, HTTP, filesystem)
- **Unit**: Edge cases integration cannot reach

Cover each code path once, at the highest level that reaches it. MUST NOT add a unit test for a path
an integration test already exercises. Add one only after `scripts/coverage.py` shows lines the
integration tests leave uncovered (see Coverage Analysis).

## Naming

- Classes: `{Component}Test` or `{Component}IntegrationTest`
- Methods: Underscore-separated behavior (`Load_many_iterations_of_config`)
- Pattern: `internal sealed class`

## Integration Test Setup

```csharp
internal sealed class MyFeatureIntegrationTest : CliIntegrationFixture
{
    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        // Register custom mocks here
    }
}
```

Mock externals only: Git (LibGit2Sharp), HTTP APIs, filesystem (`MockFileSystem`).

## Unit Test Setup

Construct the class under test explicitly. Declare doubles the tests configure or assert on as
field initializers (`private readonly MockFileSystem _fs = new();`) and build the class under test
in a `CreateSut()` helper. TUnit creates a new test class instance for every test, so each test
gets fresh fields.

Parameterized tests need `[Test]` plus one `[Arguments(...)]` per case; data sources use
`[MethodDataSource]`. Per-test setup and teardown use `[Before(Test)]` and `[After(Test)]`.

## Fixtures, Helpers, and Cleanup

- A fixture is only ever the base class of test classes; MUST NOT construct one directly. Setup that
  code creates and disposes itself (an in-process server, a composition root) belongs in a plain
  helper type such as `InProcessServer` or `CliHost`, which fixtures and tests hold as members.
- Test classes and fixtures MUST NOT implement `IDisposable` or `IAsyncDisposable`. Dispose owned
  fields in an `[After(Test)]` method: TUnit runs a derived class's hooks before its base's and runs
  every hook even when one throws.
- Helpers implement `IDisposable` or `IAsyncDisposable`; their owner disposes them.
- A test class or fixture that owns a disposable field triggers CA1001. Suppress it with
  `[SuppressMessage]` on that class, justified by the `[After(Test)]` hook that disposes the field
  (TUnit0023 enforces the hook). This is the only allowed exception: never suppress CA1001 on
  helpers, or CA2213 and TUnit0023 anywhere.

## NSubstitute Patterns

**Arrange (setting up dependencies):**

```csharp
dependency.Method().Returns(value);
dependency.Property.ReturnsNull();
dependency.Method(default!).ReturnsForAnyArgs(value);
dependency.Method().Returns([item1, item2]);
Verify.That<T>(x => x.Property.Should().Be(expected));
```

**Argument matching** (returns setup and received verification): Prefer
`ReceivedWithAnyArgs()`/`ReturnsForAnyArgs()` with `default` over `Arg.Any<T>()`:

```csharp
// Good
mock.ReceivedWithAnyArgs().SetStatus(default, default);
mock.Method(default!, default!).ReturnsForAnyArgs(value);

// Bad
mock.Received().SetStatus(Arg.Any<Status>(), Arg.Any<int?>());
mock.Method(Arg.Any<string>(), Arg.Any<int>()).ReturnsForAnyArgs(value);
```

## AwesomeAssertions

- Before writing an unfamiliar assertion or using LINQ to shape the value passed to `Should()`, run
  `ctx7 library AwesomeAssertions "<needed behavior>"`, then query the resolved ID with `ctx7 docs`.
  Check for a direct assertion, selector overload, or chaining API first.

**Preferred:**

```csharp
result.Should().BeEquivalentTo(expected);
collection.Should().AllSatisfy(x => x.Property.Should().Be(expected));
act.Should().Throw<ExceptionType>().WithMessage("pattern");
collection.Should().HaveCount(n).And.Contain(item);
dict.Should().ContainKey(key).WhoseValue.Should().Be(expected);
```

**Anti-patterns:**

- `dict!["key"]!` - use `ContainKey().WhoseValue` instead
- `HaveCount()` + `BeEquivalentTo()` - redundant; equivalence checks count
- Multiple assertions instead of `.And` chaining
- LINQ before `Should()` when an assertion-first equivalent exists. Prefer `Contain`, `OnlyContain`,
  `AllSatisfy`, `HaveCount`, `ContainSingle().Which`, and selector overloads for clearer failures.
  Use LINQ when no assertion API expresses the same outcome.
- Replacing `All(predicate)` with `OnlyContain(predicate)` without considering empty collections;
  `OnlyContain` fails when the collection is empty.

## Utilities

- `IntegrationTestFixture`: Core library integration tests
- `CliIntegrationFixture`: CLI integration with composition root
- `Verify.That<T>()`: NSubstitute matcher with assertions
- `TestableLogger`: Capture log messages
- `TestAnsiConsole`: Console output verification
- `MockFileSystem`: Filesystem testing (avoid absolute paths)
- Factory classes: `NewCf`, `NewConfig`, `NewQp`, etc.

## Test Factory Helpers (`New*` Classes)

`New*` helpers isolate tests from model-construction churn. When a model changes an initialization
value most tests ignore, update the helper instead of every caller.

**Rules:**

- Group related constructions under a concise domain-area name. Split concepts with different
  ownership or change cadence; related return types do not require separate classes.
- Use overloads or optional parameters for variants.
- Accept only test-relevant parameters, with sensible defaults for the rest.
- Test projects may depend on test-library projects, never the reverse. Shared test-library APIs
  must be public; helpers exposing internal production types stay in the owning test project.

**When to skip:** If a domain type is trivial (few properties, no `required` fields, natural
defaults), direct construction in tests is acceptable. Include a brief justification when skipping.

## Filesystem Paths

Avoid absolute paths in `MockFileSystem` (platform-incompatible):

```csharp
// Good
Fs.CurrentDirectory().SubDirectory("a", "b").File("c.json")

// Bad
"/absolute/path/file.json"
```

## Time and Background Work

`tests/BannedSymbols.txt` bans real-time waits (`Task.Delay`, `Thread.Sleep`), including polling
loops, in every test project except E2E. Never suppress the ban. Instead:

- Assert decisions where the code makes them synchronously, at the lowest layer that owns them.
- Await a signal from a test double (`TaskCompletionSource` set when the double is called).
- Drive time with `TimerObservingTimeProvider`: await `NextTimer(period)` before `Advance`, because
  background loops create timers on another thread; awaiting the next timer after `Advance` proves
  the loop finished that iteration.

If none fits, the code under test is untestable by design; change the design.

Build failure results (exceptions, error responses) directly. Open real sockets only when network
behavior is what the test checks; OS network stacks differ on resets and timeouts, so a socket used
only to manufacture an exception can hang on one platform. `Recyclarr.Core.Tests` bans sockets.

## Shared Machine Resources

Other tests, worktrees, and the developer's own servers run at the same time.

- Ports: bind port 0 and read back the port the server got. When a server must be told its port
  before it starts, use `TestPort.Next()`. Never use a fixed or default port, or a port the OS
  assigned to a listener the test has closed.
- When a child process ends early, put its exit reason (stderr) in the failure message.

## Security and Parallel Behavior

- Test authentication at the HTTP boundary: no credential, a wrong one, each accepted one, and a
  cross-site request.
- Shared state (root AGENTS.md, parallel callers): start parallel requests with `Task.WhenAll` and
  assert every response is a documented status. This is not a real-time wait.
- Assert secrets stay out of logs by registering a recording `ILogger` and checking its events.
- Send hostile input to anonymous endpoints: oversized, malformed, and control characters.

## Running Tests

- Unit and integration tests: `dotnet test` at solution level.
- One project: pass its path, such as `tests/Recyclarr.Cli.Tests/`.
- One test: `--treenode-filter "/*/*/*/TestMethodName"` (path: assembly/namespace/class/method).
- E2E tests (requires Docker services): `./scripts/run-e2e-tests.sh`.

## Coverage Analysis

Use coverage analysis to identify gaps before writing tests.

```bash
# Run tests + query uncovered lines (one-shot, preferred)
./scripts/coverage.py --run uncovered Platform Migration

# Run separately only when making multiple queries
./scripts/coverage.py --run
./scripts/coverage.py uncovered Platform
./scripts/coverage.py files Migration

# Find N files with lowest coverage
./scripts/coverage.py --run lowest 10
```

Patterns are **substring matches** (case-insensitive), not globs. Multiple patterns match files
containing ANY pattern. Examples:

- `Platform` matches `src/Recyclarr.Core/Platform/AppPaths.cs`
- `Platform Migration` matches files containing "Platform" OR "Migration"

Output format: `path:pct:covered/total[:uncovered_lines]`

CRITICAL: `--run` must succeed before querying. Investigate failures - coverage data is invalid on
failure. Run coverage BEFORE writing tests to understand gaps.

## Smoke Test

AGENTS.md (Smoke Test) says when this is required.

1. Run `git -C ../dev-configs pull`. Prefix CLI commands with `mise exec --`, which sets
   `RECYCLARR_CONFIG_DIR` to `../dev-configs/appdata`.
2. Run `mise run services` to start the shared `compose.yaml` stack.
3. Start `mise run sandbox` as a background task (AGENTS.md Local Processes) and wait for
   `API listening on` in its output. It copies the dev config at startup; restart it after editing
   that config. Use the CLI's ephemeral server only when testing ephemeral mode itself.
4. Run `dotnet run --project src/Recyclarr.Cli -- sync --preview` with `RECYCLARR_SERVER_URL` set
   to the sandbox's URL. A run with no changes proves little; also run a config that exercises the
   changed behavior.
5. Revert dev-configs edits unless they stay useful. Report useful edits to the user and commit them
   in `../dev-configs` only after approval.
6. Stop the processes and containers you started.

## End-to-End Tests

E2E tests run the published `recyclarr-server` process against containerized Sonarr/Radarr
instances and drive sync through the generated `Recyclarr.Client`; the CLI is out of scope. Tests
assert structured job results and service state, never process output or log text. The server
loads config once at startup, so a test needing a different config restarts it with another
fixture.

### Running E2E Tests

**MANDATORY**: Use `./scripts/run-e2e-tests.sh` - never run `dotnet test` directly for E2E tests.
The script outputs a log file path; use `rg` to search logs without rerunning tests.

### Resource Provider Strategy

The test uses multiple resource providers to verify different loading mechanisms:

All providers MUST be local (`path`, never `clone_url`), in every server an E2E test starts. Paths
are relative: `ServerFixtures` copies each `Fixtures/` folder into the server's config directory. A
download makes tests fail when GitHub is slow, and a pinned one cannot reveal upstream changes. The
harness makes Git refuse downloads; MUST NOT lift that. Test Git behavior in
`GitProviderLocationTest`, which fetches from a local repository.

#### Official Guide Files

```yaml
- name: trash-guides
  type: trash-guides
  path: trash-guides
  replace_default: true
```

**Purpose**: Baseline data that tests real-world compatibility.

**Use for**: Stable CFs that exist in official guides (e.g., `Bad Dual Groups`, `Obfuscated`).

`Fixtures/trash-guides/` holds copies of only the upstream files the tests use, at their upstream
paths. Maintain them as part of the change that affects them:

- **Source**: all copies come from the one commit recorded in `settings.yml`. MUST NOT edit them;
  put content a test needs to control in `trash-guides-override/`.
- **Add**: copy the file and what a sync pulls in with it. A quality profile needs the CFs in its
  `formatItems`, plus each CF group that has `default: "true"` and lists the profile, with that
  group's CFs. Run from the repository root:
  `git -C ../guides archive <commit> <paths> | tar -x -C <Fixtures/trash-guides path>`.
- **Update**: when a test needs newer upstream content, or when upstream changes the structure of
  data Recyclarr reads: `metadata.json`, JSON fields, or how profiles, CF groups, and CFs refer to
  each other. Check for such changes whenever you add copies or change how Recyclarr reads guide
  data. Sync `../guides` first and take its latest commit. Select the files again by the Add rule
  instead of refreshing the current list, because references move between files; find moved files by
  `trash_id`. Replace every copy, record the commit, and correct assertions that expect old guide
  values. Newer upstream commits alone are no reason to update.
- **Remove**: when a test stops using a guide resource, delete the copies nothing else references.

#### Local Custom Format Providers

```yaml
- name: sonarr-cfs-local
  type: custom-formats
  service: sonarr
  path: custom-formats-sonarr
```

**Purpose**: Tests `type: custom-formats` provider behavior specifically.

**Use for**: CFs that need controlled structure or don't exist in official guides.

#### Trash Guides Override

```yaml
- name: radarr-override
  type: trash-guides
  path: trash-guides-override
```

**Purpose**: Tests override/layering behavior (higher precedence than official guides).

**Use for**:

- Quality profiles with known structure for testing inheritance
- CF groups with controlled members for testing group behavior
- CFs that override official guide CFs (e.g., HybridOverride)

### Fixture Directory Structure

```txt
Fixtures/
  recyclarr.yml              # Test configuration
  settings.yml               # Resource provider definitions
  custom-formats-sonarr/     # type: custom-formats provider (Sonarr)
  custom-formats-radarr/     # type: custom-formats provider (Radarr)
  trash-guides/              # type: trash-guides provider (unmodified upstream copies)
  trash-guides-override/     # type: trash-guides provider (override layer)
    metadata.json            # Defines paths for each resource type
    docs/
      Radarr/
        cf/                  # Custom formats
        cf-groups/           # CF groups
        quality-profiles/    # Quality profiles
      Sonarr/
        cf/
        cf-groups/
        quality-profiles/
```

### When to Use Each Provider Type

#### Use Official Guide Files When

- Testing sync of real-world CFs that are stable
- Testing compatibility with actual guide data structures
- The specific CF content doesn't matter, just that syncing works

#### Use Hand-Written Fixtures When

- Testing specific inheritance/override behavior
- Testing resources that don't exist in official guides
- Testing provider-specific loading behavior
- You need controlled, predictable resource structure

### Trash ID Conventions

- `e2e00000000000000000000000000001` - E2E test Radarr quality profile
- `e2e00000000000000000000000000002` - E2E test Sonarr quality profile
- `e2e00000000000000000000000000003` - E2E test Sonarr guide-only profile
- `e2e00000000000000000000000000010` - E2E test Sonarr CF group
- `e2e00000000000000000000000000011` - E2E test Radarr CF group
- `cf000000000000000000000000000001` through `cf000000000000000000000000000008` - Local test CFs

**Convention**: Local test trash IDs use a `cf` prefix so YAML treats them as strings without
quoting. Never use all-numeric trash IDs in fixtures.

### Adding New Test Cases

For official guide content, follow Official Guide Files. For hand-written content:

1. **For new CFs**: Add JSON to appropriate `custom-formats-*` or `trash-guides-override/docs/*/cf/`
2. **For new QPs**: Add JSON to `trash-guides-override/docs/*/quality-profiles/`
3. **For new CF groups**: Add JSON to `trash-guides-override/docs/*/cf-groups/`
4. **Update metadata.json** if adding new resource type paths
5. **Update recyclarr.yml** to reference the new trash_ids
6. **Update test assertions** in `RecyclarrSyncTests.cs`

### metadata.json Structure

The metadata.json file tells Recyclarr where to find each resource type:

```json
{
  "json_paths": {
    "radarr": {
      "custom_formats": ["docs/Radarr/cf"],
      "qualities": [],
      "naming": [],
      "custom_format_groups": ["docs/Radarr/cf-groups"],
      "quality_profiles": ["docs/Radarr/quality-profiles"]
    },
    "sonarr": { "..." }
  }
}
```

**Important**: Paths must not contain spaces. Use `cf` instead of `Custom Formats`.
