# ADR-041: API instances beside YAML instances

- **Scope:** `src/Recyclarr.Core/Config/`, server configuration loading, the server database, and
  instance writes under `/api/v1/instances`

## Context

Configuration was only YAML that users edit on the server (ADR-019). The web UI must add, edit, and
delete Sonarr and Radarr instances, and the UI must eventually edit every section YAML can express.
Configuration as code stays: users keep YAML in git and expect the server never to change it. Both
kinds of instance must sync together, so a second source must not create a second loading,
validation, or sync path.

## Decision

An instance comes from one of two sources: a YAML instance, which the user maintains in YAML files,
or an API instance, which Recyclarr stores and clients change through its API. Both sources feed one
instance pool that sync, scheduling, and the instances API read. Code outside the sources MUST NOT
branch on the source, except to decide whether a write is allowed.

### One domain model

- Each source adapts its own representation to the same configuration domain model. MUST NOT add a
  domain model shaped for the UI or narrowed to what the API can set today.
- Validation and clash checks (duplicate names, a shared base URL) run on the domain model, over the
  pool of both sources, and follow the instance rules in ADR-019.
- YAML authoring features stay at the YAML boundary: secrets, includes, and deprecation handling. An
  API client that wants templates applies them itself and sends ordinary requests. Request format
  errors stay at the API boundary.
- The server database stores API instances. Its entity shape is a storage detail that maps to the
  domain model.

### Writes

- A write is an API request that creates, changes, or deletes an API instance. The server rejects
  writes to YAML instances and never edits YAML files (ADR-019).
- A write validates the whole pool with the change applied, because a change to one instance can
  invalidate another. An accepted write is stored and published at once, without waiting for the
  refresh tick. Writes and snapshot publishing run one at a time.
- A write may omit the instance API key to keep the stored key. Keys never appear in responses
  (ADR-012).

### Settings the API cannot set yet

Until the API covers a configuration section, an API instance leaves it unset, and an unset section
MUST NOT change anything on that instance's service during a sync. This is the same rule Recyclarr
applies everywhere: it does not touch what it does not own. If a section cannot meet this rule, API
instances start disabled and stay out of syncs until the API covers that section.

### Storage limits

- Instance API keys are stored in plain text in the server database, the same exposure as YAML
  files. An encryption key stored beside the database would protect nothing.
- An ephemeral server has an in-memory database, so it sees only YAML instances. It MUST NOT open a
  persistent server's database, which that server may be using.

## Rejected Options

- The server edits YAML files: config directories can be read-only or kept in git, and rewriting a
  file loses its comments and layout.
- The database replaces YAML: configuration as code stays a supported way to configure Recyclarr.
- A separate model for API instances: two validation and sync paths that drift apart.
- Validating only the changed instance: a rename or base URL change can clash with another instance.
- Secrets and includes for API instances: they exist to help people write YAML; an API client sends
  the final values.

## Consequences

- Connection checks and clash checks run on the domain model. Checks of the other configuration
  sections still run on the YAML form, because only YAML can set those sections today; move each one
  to the domain model when the API can set its section.
- Every configuration section the API adds must define what an unset value does.
- A user who adds instances in the UI needs a persistent server. `recyclarr sync` without a server
  address starts an ephemeral server and does not see them.
- If the database ever leaves the server's control (backups, exports), stored keys need encryption.

## History

- 2026-11-30: API instances join YAML instances in one pool and one domain model.
