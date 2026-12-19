# ADR-025: Recyclarr-owned sync schedule

- **Scope:** `src/Recyclarr.Server/Sync/Schedule/`, `server.schedule` in `settings.yml`

## Context

The persistent server owns sync execution (ADR-024), so it also owns the schedule: one global cron
schedule from `settings.yml`, an off switch for external schedulers, and an API that reports the
next occurrence. Overlapping occurrences must be recorded as skipped, missed ones must not replay,
and tests must drive time without the real clock.

## Decision

Recyclarr computes occurrences with Cronos in a background service and enqueues sync jobs (ADR-024).
`settings.yml` is the only source of schedule state.

- The schedule is parsed at startup; an invalid cron expression fails startup.
- Occurrences use the system time zone. No time zone setting: the OS convention (`TZ`,
  `/etc/localtime`) already covers containers and native installs.
- The scheduler waits on the server's injectable clock until each occurrence, then either queues a
  scheduled job or records a skipped one.
- Each next occurrence is computed from the current time, so missed occurrences are never replayed.
- The schedule endpoint's next occurrence uses the same calculation the scheduler waits on.
- Ephemeral servers never schedule.

## Rejected Options

- Scheduler-library cron triggers: persisted ones must be reconciled with `settings.yml` on every
  start, and they hide the next occurrence from the API.

## Consequences

- The schedule is plain configuration and fully visible through the API.
- Tests advance a fake clock instead of waiting.
- A clock jump past several occurrences in a running server produces one catch-up job.

## History

- 2026-10-05: The server schedules syncs from `settings.yml`, replacing the container cron job.
