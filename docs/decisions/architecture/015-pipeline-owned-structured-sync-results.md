# ADR-015: Pipeline-owned structured sync results

- **Scope:** `src/Recyclarr.Core/Sync/`, `src/Recyclarr.Core/Pipelines/`

## Context

Diagnostic prose cannot carry sync decisions to the HTTP API without transporting messages or
reconstructing context that producers discarded. Every consumer (CLI rendering, HTTP results,
notifications) needs the same facts. Core must stay free of console, logging, notification, HTTP,
and serialization concerns; preview and apply must report the same planned state; and sync state
must never claim a service write that was not acknowledged. Clients that check a planned sync
against a policy need every value the sync manages, not only the changed ones.

## Decision

Core returns pipeline-owned semantic results: typed outcomes and planned resources that each
pipeline defines. Producers keep the facts every adapter needs, and no adapter's presentation shapes
them.

### Stages

Planning reads only configuration and cached guide data; it never contacts the service. Each
pipeline then fetches service state and calculates its outcomes and planned resources, and only
apply mode persists them. Preview stops before persistence, so preview and apply report the same
calculated result. A dependent pipeline starts only after the pipelines it depends on have
persisted, because it may need what they created.

### Result shape

Core returns one self-contained result per run, with one result per instance and, inside it, one per
pipeline. Results carry no transport identity such as a job ID; the server associates them with its
job. Each pipeline owns its concrete result, outcome, and planned resource types; shared types carry
only what every pipeline has, such as status.

Planning outcomes belong to the instance, because planning checks relationships across pipelines
before any of them runs.

### Status and dependencies

- A resource is incomplete when its planned change did not apply, so the service still holds stale
  or wrong data for it. A planned target the service does not have (for example, a quality an older
  service version lacks) holds no wrong data and is not incomplete.
- Status derives from completeness: nothing to do, or everything up to date, is success. Pipelines
  that are not configured or do not apply to the service are absent from the result.
- Only full success satisfies a dependency; a partial, failed, or blocked pipeline blocks its
  dependents, while independent pipelines continue.
- Instance and run status derive from their children's terminal results.

### Semantic model

- An outcome explains a decision, rejection, skip, or failure
- A planning outcome explains a condition found before pipeline execution
- A planned resource is one resource the sync manages, with every value it manages, changed or not;
  it is calculated before persistence and is not proof of application
- A planned resource's action is create, update (at least one managed value changes), or unchanged
- A planned value carries the desired value, the service value (absent on create), and whether it
  changes, decided by the same equality the pipeline uses to decide whether to write
- A fault is unexpected and is not an outcome
- Progress is transient and is not part of a terminal result

Core outcomes contain no diagnostic severity or rendered message. Pipeline status and blocking
planning outcome types communicate hard stops. The server assigns each outcome type one severity by
the criteria of ADR-033.

### Shared execution invariants

Every pipeline follows the same rules:

1. Unexpected exceptions propagate to the owning boundary. Pipeline exceptions reach the instance
   boundary; cancellation and failures outside an instance attempt reach the run boundary.
2. Only recognized resource-local failures may become outcomes.
3. Resource-local continuation is allowed only for independent resource units.
4. Preview never writes service state or sync state.
5. Sync state records only acknowledged successful writes and deletions.
6. Handled partial persistence saves acknowledged state before returning.
7. Sync-state persistence failure propagates as an operational failure.
8. Logs and progress never affect terminal status.

Batch and singleton pipelines fail or succeed at the granularity of their service requests.

### Planned resources and outcomes

- A planning outcome blocks the instance when the configuration it describes cannot be resolved
  unambiguously, because dependent pipelines would then sync an incomplete or wrong selection. One
  that leaves the resolved selection intact does not block.
- A resource's identity is its guide ID when it has one, otherwise its configured name; names are
  descriptive context.
- A value the sync could manage but leaves to the service carries that reason.
- Values the sync never manages, and full service snapshots, stay out of results.
- Every outcome keeps the configuration context needed to locate and fix its cause.

### Operational failures

Expected service failures use safe categories such as unavailable, unauthenticated, unauthorized,
rate limited, or rejected change. Resource-local rejections belong to pipeline results.
Instance-wide failures stop the instance. Unexpected failures expose only an opaque fault reference
outside Core presentation concerns. ADR-017 defines fault attribution and continuation across
independent instances.

## Rejected Options

- Diagnostic events as the authoritative result: prose loses the context consumers need.
- Serializing transaction and service resource models: couples consumers to internal and service
  shapes, and ships full resources nothing reads.
- A typed aggregate with one nullable property per operation behind an `object?` operation contract:
  hides status and dependency rules and loses typing at the boundary.

## Consequences

- Preview and apply share one calculated result contract.
- Status and dependency behavior are explicit and testable.
- Every pipeline needs deliberate outcome and planned resource models.
- Consumers that report only changes filter by action and changed values.
- Partial persistence needs careful sync-state bookkeeping.

## History

- 2026-05-16: Operations return typed results collected into a per-instance aggregate.
- 2026-08-19: Replace the aggregate with pipeline-owned semantic outcomes, deltas, and statuses.
- 2026-09-13: Planning outcomes belong to the instance.
- 2026-09-17: Fault attribution moves to ADR-017.
- 2026-11-02: Unknown Custom Formats are blocking planning outcomes.
- 2026-11-03: Blocking planning outcomes are defined by a criterion instead of a list.
- 2026-11-05: Targets missing from the service are not incomplete resources.
- 2026-11-08: Deltas become planned resources with every managed value, changed or not.
