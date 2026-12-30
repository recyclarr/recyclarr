# ADR-012: Configuration served as the instances resource

- **Scope:** any HTTP representation of configuration under `/api/v1/instances`

## Context

Configuration is a set of named instance sections, so a `/config` resource and an `/instances`
resource would expose the same state under two URLs. Configuration contains secrets (instance API
keys) that must never reach clients. Once a DTO ships in the OpenAPI spec, generated clients bind to
it, and storage may later move from YAML to a database with mutation endpoints.

## Decision

`/api/v1/instances` is the only HTTP view of configuration. MUST NOT add a `/config` or `/configs`
resource.

- The collection lists every instance from both sources (ADR-041) in one shape, with its source. An
  instance left out of the sync pool (ADR-019) is listed with its errors.
- **What syncs use for an instance is a sub-resource of that instance**, apart from its connection
  and status, because clients poll those and resolving a configuration needs guide data. It shows
  the configuration in use, with guide defaults applied and with the reason for each entry that
  syncs skip, so clients never resolve configuration themselves.
- **Data read live from Sonarr or Radarr stays outside that sub-resource**, beside it under the
  instance. What Recyclarr is set to sync and what the service has now can differ, and one address
  that mixes them hides which one a client sees. The service's version may decide which configured
  values apply; without it, the response names those values as unknown and still answers.
- A YAML file that does not parse names no instances, so its error appears as a server diagnostic
  (ADR-035), not on an instance; instances it held keep their last good versions (ADR-019).
- Routes address instances by name (ADR-042).
- **DTOs are domain-shaped, not YAML-shaped.** Deprecated aliases, compatibility shims, and file
  layout stay behind the parse boundary, so a storage change is invisible to clients.
- **Secrets are absent, not masked.** Instance API keys and similar secrets have no field in the
  DTO.
- **Mutation extends the same URLs** and applies only to API instances. A change to what syncs use
  goes to an address below the configuration sub-resource, one for each part that users save as a
  whole. The source tells clients which instances accept writes; the server rejects writes to YAML
  instances.

## Rejected Options

- `GET /api/config` as one document: no consumer wants a config blob, and it duplicates instances.
- `/configs` collection mirroring YAML sections: exposes file layout as the contract.
- The whole configuration in each instance list item: clients poll the list for status, and would
  load and resolve every configuration each time.

## Consequences

- One URL owns instance configuration.
- Secrets cannot leak through the API whatever lands in a gitops repository.
- Non-instance settings (`settings.yml`) have no API view; one must be designed if a consumer
  appears.

## History

- 2026-07-24: `/instances` is the only configuration resource; secrets absent; read-only.
- 2026-09-26: Instance configuration routes deferred until a consumer exists (ADR-019).
- 2026-11-30: The list covers both sources; API instances accept writes (ADR-041).
- 2026-12-30: What syncs use is a sub-resource of the instance, apart from live service data.
