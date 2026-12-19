# ADR-004: Automatic migrations at startup

- **Scope:** `src/Recyclarr.Core` migration steps, server startup

## Context

Migrations move files and directories between Recyclarr versions. A manual `recyclarr migrate` step
confused users: commands failed until they ran it, and migrations must run eventually anyway. The
server owns the data directory, so it is the process that must find the data in its current layout.

## Decision

The server runs every migration step at startup, before it loads configuration or serves a request.
A failed migration stops startup with a non-zero exit and remediation steps. There is no migration
command and no optional migration.

Migrations work only inside directories whose paths are already resolved; relocating a root
directory is not a migration (the step contract states why).

## Rejected Options

- Manual `migrate` command as the only path: adds a step with no benefit and blocks other commands.

## Consequences

- Users never run a migration step.
- A root directory move needs its own diagnostic and user action.

## History

- 2026-02-20: Run migrations automatically at startup; `migrate` becomes a deprecated no-op.
- 2026-09-26: Migrations run in the server; the CLI no longer migrates and `migrate` is removed.
