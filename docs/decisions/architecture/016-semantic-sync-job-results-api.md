# ADR-016: Semantic sync job results API

- **Scope:** `src/Recyclarr.Server/Features/Sync/` (job creation, job, and results endpoints)

## Context

Clients poll job progress many times while a sync runs; terminal outcomes and planned resources are
read once, after completion, and can be tens of KB per instance. Generated clients need explicit
schemas, HTTP status must describe the request rather than the background sync, and server-owned
configuration details must not leak through the sync API.

## Decision

Terminal results live on one sub-resource of the job, as semantic DTOs that the server maps from
Core results. The polled job resource carries only status and progress.

### Request and job lifecycle

Job creation validates only the request against the loaded configuration (ADR-019); an invalid
request creates no job. Planning, transaction, and persistence happen inside the background job.

HTTP status describes the current request, never the background sync: a failed sync's results are a
successful read, and reading results before the job is terminal is a conflict, not an empty success.
HTTP 500 is reserved for failure while handling the current request.

### Response shape

Each instance carries its service as the discriminator of a Sonarr or Radarr response type, so a
pipeline whose shape differs by service keeps one property name. Pipelines that are not configured
or do not apply are omitted; a blocked pipeline names its blocking dependency.

Each pipeline response lists every resource the sync manages once, changed or not, so a client can
check the full planned state without reading Sonarr or Radarr. Each resource has its planned action
and its managed values; a pipeline that manages settings rather than resources has one optional
settings object instead of a list. Custom format deletes are a separate list of identities.

Each value carries its value after the sync, its current service value (none on create), and whether
it changes. Clients read the change flag rather than comparing values, because the server compares
some values semantically.

A value object holds only that plan state, so clients read every value the same way. What identifies
a value, and why it has its desired value, sit beside the value object on the entry that owns it,
never inside it. Example: a custom format score entry has `name`, `trashId`, and `reason` next to
its `value`. A reason appears only where a value can be either managed or unmanaged (glossary); a
resource whose values are always managed has none.

### Outcomes

Planning and pipeline outcomes share one envelope, mapped once on the server from Core outcomes. It
carries:

- A code that is a string, never an enum, so a new code does not break generated clients
- Severity and whether the outcome blocks, both fixed per code (ADR-033)
- English text rendered by the server, the fallback for a code a client does not word
- The resource the outcome is about
- The facts specific to the code, as named values

Clients MAY word an outcome themselves from its code and facts (ADR-043), show the server's text for
a code they do not word, and MUST handle an unknown code without failing. Each code's data shape is
a server record; the OpenAPI document publishes those schemas and maps each code to its schema. The
document lists every published code with one sentence on when a client receives it, generated from a
description each code MUST declare. Clients learn the cases to handle from that list, since the code
has no enum.

An outcome appears under each resource it affects, even when that repeats it. A response never
refers to a resource elsewhere in the response by identity. One instance-level source of a problem
that affects several quality profiles, such as the instance `quality_definition` on Sonarr v5,
appears under each affected profile; profiles that use their own source show nothing.

The API MUST report each outcome on its own and MUST count separate outcomes wherever it gives
counts. Merging, grouping, or summarizing outcomes for display (for example, one line for many
adopted custom formats) is each client's presentation choice; no response shape, count, or order may
depend on it.

The response does not include request settings, progress snapshots, full Sonarr or Radarr resources,
values outside the resources Recyclarr manages, or raw Core models.

### Contract ownership

Core owns semantic results. Server explicitly maps Core results into transport DTOs. Server DTOs may
flatten Core aggregates, sanitize fields, and omit implementation data, but no current renderer or
logger dictates their shape.

Core types contain no serialization attributes for this API. Server does not directly serialize Core
domain models.

### Failures

Resource-local failures appear as typed pipeline outcomes. Instance-wide service failures and
unexpected instance faults attach to the instance result. Unexpected failures outside an instance
attempt attach to the job result. Faults expose only opaque references. Parent status derives from
child results; one failure is not duplicated at every level.

The API never exposes credentials, server paths, service URLs, raw response bodies, exception
messages, stack traces, or C# type names.

### Versioning

- Adding an optional pipeline or an outcome code is additive within an API version
- Removing an outcome code, or renaming or removing a field of its data, is breaking
- Adding a status value is breaking because generated clients may use exhaustive switches
- Removing, renaming, or changing field meaning requires a new API version
- Core changes do not affect API versioning unless the mapped HTTP contract changes

## Rejected Options

- Results embedded in the polled job resource: serializes a large static payload on every poll.
- One endpoint per pipeline or resource: the CLI needs every operation at once, so this multiplies
  round trips.
- Reporting a shared problem once with a list of affected resource identities: adds cross-references
  that no other part of the response uses.
- An empty successful result while the job runs: hides that results do not exist yet.
- A typed variant or named collection per outcome: each new outcome changes the schema, and an older
  client that switches over variants fails on one it does not know.
- Outcomes without a server `message`: a client that does not know a code has nothing to show.
- Outcomes grouped by the server, or counts of grouped lines: one client's wording choice becomes an
  API contract that every client must follow, and changing it breaks them.
- An open enum on `code` (known values or any string): the C# and TypeScript client generators
  handle it poorly, and API reference pages show it as a choice between two types.
- Changed values only: a client checking a planned profile against a policy must also read the
  service.
- Full planned state beside separate change lists: reports each change twice, in two places.
- `reason` inside the value object: the value shape then differs by pipeline, and clients must know
  where `reason` can appear and what its absence means.

## Consequences

- Polling cost is independent of terminal result size.
- HTTP and sync statuses cannot be confused.
- Core and transport models evolve separately; the server maps every result variant explicitly.
- Clients make a second request after the job completes.

## History

- 2026-07-26: Results move to a separate sub-resource of the job.
- 2026-08-19: Results become semantic DTOs; 409 until the job is terminal.
- 2026-09-17: Faults attach to instances and jobs (ADR-017).
- 2026-09-26: Job creation no longer validates configuration (ADR-019).
- 2026-10-18: Outcomes appear under each affected resource; no cross-references by identity.
- 2026-11-05: Outcomes use one envelope with a server-rendered message and string codes.
- 2026-11-08: Results include every managed resource and value, changed or not.
- 2026-11-12: Value objects hold only plan state; identity and reason sit beside them.
- 2026-12-02: `message` becomes an English fallback; clients may word outcomes from code and data.
- 2026-12-03: The OpenAPI document lists every code with its meaning.
- 2026-12-20: The API reports and counts each outcome separately; grouping is presentation.
