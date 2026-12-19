# ADR-022: The CLI logs only to the console

- **Scope:** `src/Recyclarr.Cli/Logging/`, `src/Recyclarr.Cli/Server/HttpTrafficLogHandler.cs`

## Context

As an HTTP client of the server, the CLI has few log events of its own; CLI log files mostly
duplicated server log lines that the server already writes. Bug reports still need the requests and
responses as the CLI saw them. API client tools such as kubectl and gh write no log files and print
diagnostics on request.

## Decision

The CLI MUST NOT write log files; it logs only to the console. The server keeps the durable record.

- By default, log events are silent and formatted command output carries everything the user sees.
  Errors still log until command setup finishes, so early failures show.
- A log option sends log events, at the level it names, to the console and hides formatted output.
- Only that option selects log output. Redirected output (pipes, files, `docker exec` without `-t`)
  MUST NOT switch to it, because users would lose command output they asked for; the console detects
  a non-interactive stream and drops colors and live displays itself.
- Each server request logs its method, URL, status, and duration; request and response bodies log
  only at the most detailed level. Headers are never logged, because they carry the API key.
- The server's log retention setting applies to server logs only.

## Rejected Options

- CLI log files with their own retention setting: duplicates the server's record.
- Switching to log output when stdout is redirected: hides formatted output from every `docker exec`
  user and from commands whose output is the result, such as list commands.

## Consequences

- The CLI has no log directory or retention setting.
- A user captures a full exchange with the most detailed log level and a redirect.
- A failed CLI run leaves no log unless the user reruns it with the log option.

## History

- 2026-09-27: Remove CLI log files; log HTTP traffic to the console under `--log`.
- 2026-12-03: Redirected output no longer selects log output; only `--log` does.
