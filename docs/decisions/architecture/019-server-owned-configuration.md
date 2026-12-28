# ADR-019: Server-owned configuration validated at startup

- **Scope:** `src/Recyclarr.Server` startup and configuration loading, sync job creation

## Context

Configuration problems can only be fixed where the server runs. Parsing on each sync request hid
them until a client started a sync, and clients received only a generic error. Config paths in a
request also meant different things for an ephemeral server, which shares the caller's filesystem,
and a remote server, which does not. A persistent server runs for weeks while users edit its YAML
files and start syncs from the web UI or the CLI, so an edit must apply without a restart. Content
of the config directory may come from bind mounts or network shares.

## Decision

Configuration files are read from the server's config directory. API instances are a second source
of instances (ADR-041). The resolved configuration (files plus the provider data their includes
read) follows both the files and provider data, and only instances that validate are ever published.

### Configuration lifecycle

- The server validates its configuration files when it starts, as soon as provider data is available
  for template includes. It already listens by then (ADR-044). The result is an immutable snapshot
  of instances.
- Configuration inputs are every file the configuration reads from outside provider data, for
  example local include files. A path that was read or looked up counts even when the file is
  missing, so creating it is a change.
- A persistent server compares the contents of its configuration inputs on a schedule that does not
  depend on syncs (the resource refresh tick, ADR-031), so problems surface whether or not a sync
  runs. Content comparison works on bind mounts and network shares, where file change notifications
  are unreliable. A change resolves the configuration again and publishes it under the instance
  rules below. Errors are logged once; the server resolves again only after the inputs change again.
- Each sync request, from a client or the schedule, also checks the configuration inputs before it
  selects instances, so a sync uses every edit saved before it was requested. The check reads
  provider data without changing it, so it runs while another sync holds that data.
- Each resource refresh that changes provider data resolves the configuration again; a provider
  update that makes a valid instance invalid is reverted (ADR-031).
- `settings.yml` and environment variables require a restart: they select the providers and schedule
  that the running server is built from.
- Clients cannot name configuration files. An environment variable selects a different config
  directory for either launch model (ADR-036).

### Instance problems

The server checks each instance on its own, at startup, on each reload, and on each API instance
write. A change to several instances gives the same result as separate changes to each, so the
timing and grouping of edits never decide which instances run.

- A valid instance is published.
- An invalid instance with a last good version keeps that version, and the rejected change is listed
  as a server diagnostic (ADR-035).
- An invalid instance with no last good version (new, or at startup) is left out of the sync pool.
  It stays in the instance list with its errors and is listed as a server diagnostic. Every later
  change checks it again, so fixing it adds it to the pool.
- A clash (duplicate names, or instances sharing a base URL) rejects the changed instance; the
  unchanged instance keeps running. At startup nothing has changed, so every instance in the clash
  is left out.
- A YAML file that does not parse has no instance names, so the file is the unit: its instances keep
  their last good versions, or at startup are not loaded. One diagnostic names the file.

### Startup failures and warnings

- Instance problems never stop startup. The server logs each one and starts with the valid
  instances.
- Deprecations are logged as warnings at startup and on each reload, and listed as server
  diagnostics (ADR-035).
- A server with no instances starts. Guide and template resources remain available, and sync job
  creation is refused.
- If a git resource provider cannot refresh but data from an earlier run exists, the server logs a
  warning and uses the cached data. Without any data, the server keeps running and refuses requests
  that need instances (ADR-031).

### Request-time failures

- A sync request that names unknown instances is rejected with the unknown and the available names.
  It creates no job.
- Sonarr and Radarr failures can happen at any time, so only requests detect them. Every endpoint
  that calls a service reports the same typed failure categories used by sync results; endpoints
  outside sync jobs return them in their error response (ADR-043).

### Configuration authoring

Users edit YAML configuration by hand on the server, and the server never writes configuration
files. Instances that clients change through the API are API instances (ADR-041), and
`/api/v1/instances` is their HTTP view (ADR-012).

- No endpoints list, read, or write configuration files.
- The server may return generated configuration text, such as starter templates. The client decides
  where to write it; the server's config directory may be read-only, or on another machine.

## Rejected Options

- Per-request loading with typed configuration problems returned to clients: clients cannot fix
  server files, and administrators learn of problems only when a request fails.
- Client config paths passed to ephemeral servers only: a command would mean different things per
  launch model.
- Server writes starter configs into its config directory: fails for read-only mounts, and a remote
  server writes where the user cannot edit the file.
- Restart-only configuration: an edit made without a restart looks applied but is silently ignored,
  unlike scheduled runs that read the configuration fresh.
- Reloading only when a sync starts: configuration errors surface only when a sync runs.
- File system change notifications as the only change signal: unreliable on bind mounts and network
  shares, and editors save in several steps.
- One invalid instance blocks all instances: an invalid API instance would keep the server, and the
  UI that can fix it, from starting.
- Rejecting a whole change when any instance in it is invalid: the result would depend on how edits
  are grouped.

## Consequences

- Administrators see configuration problems as soon as the server starts or an edit is checked.
- A sync request uses every configuration edit saved before it. Other readers, such as the instance
  list, see an edit within about one refresh tick when no reader holds provider data. A sync in
  progress keeps the configuration it started with.
- An invalid instance affects only itself. Diagnostics do not change the exit code (ADR-035), so a
  CLI `sync` on an ephemeral server with a broken instance syncs the others and exits 0.
- A provider update that breaks an instance is logged and reverted; the server keeps running.
  Rejected edits, reverted provider updates, and deprecations stay visible to clients as server
  diagnostics until fixed (ADR-035).

## History

- 2026-09-26: Load configuration once at startup; remove client-supplied config paths.
- 2026-10-21: Resolve configuration again when provider data changes; files stay fixed.
- 2026-10-31: Allow returning generated configuration text; the server still never writes files.
- 2026-11-05: Reload configuration when its input files change; `settings.yml` still needs a
  restart.
- 2026-11-15: Deprecations and rejected changes are exposed to clients as server diagnostics.
- 2026-11-30: Check each instance on its own; instance problems no longer stop startup. API
  instances become a second source (ADR-041).
- 2026-12-19: Checking configuration inputs when a sync starts is allowed beside the scheduled
  check.
- 2026-12-20: Every sync request checks configuration inputs before it selects instances.
- 2026-12-28: Missing provider data no longer stops startup.
