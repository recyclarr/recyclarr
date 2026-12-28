# ADR-010: Two-exe deployment and ephemeral launch

- **Scope:** `src/Recyclarr.Cli/Server/`, `src/Recyclarr.Server/Program.cs`, lifeline monitoring,
  packaging

## Context

The CLI is an HTTP client of the server. It must work with no server running and against a
persistent server (Kubernetes, Docker). On Linux, macOS, and Windows, a server that the CLI starts
must not outlive it, even when the CLI crashes. ASP.NET Core types must not reach the CLI.

## Decision

The CLI and the server are separate executables. The CLI never links the server; its build only
places the server binary beside the CLI, where the CLI finds it.

### Launch models

**Centralized**: a server address is configured (ADR-021). The CLI connects to it and manages no
process. The Docker image points the CLI at its own server, so `docker exec` commands never start an
ephemeral server. A container started with a command other than the server has no server at that
address, so the image drops the address there and a one-off command launches ephemerally. One-off
containers do not target a server elsewhere; `docker exec` or a host CLI covers that.

**Ephemeral (attached)**: no address is configured. For each command:

1. The CLI starts the server in ephemeral mode with the lifeline, on a loopback address with a port
   the OS chooses, and with its standard streams redirected.
2. The server binds, then writes `READY:{port}` to stdout.
3. The CLI reads that line and uses the port for the rest of the command.
4. The CLI asks the server until its provider data has loaded or is unavailable, as it does with a
   server at a configured address.
5. When the CLI exits or crashes, the lifeline stops the server.

The `READY` line means that the server listens, not that provider data is ready (ADR-044). It
replaces polling for the port, which the CLI cannot know in advance. An ephemeral server writes
nothing else to stdout and only error log events to stderr, so a server that exits before `READY`
(for example, invalid settings) can tell the CLI why. The CLI does not forward server logs; the
server's own log files hold them.

### Lifeline and mode are separate options

The lifeline (stop when the launching process ends) and ephemeral mode (an in-memory database and no
sync schedule) are separate command-line options, because launchers need them independently:
`recyclarr serve` wants the lifeline for a persistent server, and Docker or systemd want neither.
Without the lifeline option no monitoring runs, so a container's closed or non-terminal stdin never
causes a false shutdown.

With the lifeline, the server stops when either its stdin pipe closes (the OS closes it when the
parent exits or crashes) or the parent process is gone, whichever it notices first.

MUST NOT infer the lifeline from whether stdin is redirected: that gives false positives in Docker
without `-t`, Git Bash on Windows, and CI runners. The explicit option follows LSP servers
(`--clientProcessId`) and HashiCorp go-plugin.

### Forced kill as a backstop

The CLI launches the ephemeral server through CliWrap, which force-kills the child when the CLI
process ends: through the OS on Linux and Windows, and on every platform when the runtime shuts down
(for example, on SIGTERM). On a normal exit the CLI closes the lifeline first and waits for the
server to stop, so the kill finds nothing to do. A forced kill loses nothing, because an ephemeral
server keeps its database in memory.

The lifeline stays the primary mechanism. The forced kill gives the server no graceful shutdown,
does not run on macOS when the CLI crashes or is killed, and does not apply to `recyclarr serve`,
which launches its persistent server with `System.Diagnostics.Process`.

## Rejected Options

- Server embedded in the CLI as a library: puts ASP.NET Core types or a wrapper abstraction into the
  CLI.
- Detached ephemeral server with an idle timeout, shared by rapid invocations: needs port discovery,
  stale-process detection, idle tracking, and per-platform detach semantics to avoid a cold start
  that has not proven to matter. Revisit if cold start becomes a measured problem; the handshake and
  HTTP interface would not change.
- Relying on the launcher's forced kill alone, without the lifeline: the server never shuts down
  gracefully, macOS crashes leave it running, and `recyclarr serve` gets no protection.

## Consequences

- The two binaries ship together (packages, Docker image, CI artifacts).
- Every ephemeral command pays a server cold start. Git resource providers are fetched only when
  their cached data is stale (ADR-031), so most commands start without network access.

## History

- 2026-05-20: Separate executables; the CLI launches an attached ephemeral server with a lifeline.
- 2026-10-08: The Docker image targets its own server over IPv4 through `RECYCLARR_SERVER_URL`.
- 2026-10-11: `recyclarr serve` uses the lifeline; ephemeral servers stop forwarding logs to the
  CLI.
- 2026-10-21: Ephemeral servers skip git fetches while cached provider data is fresh.
- 2026-12-10: CliWrap's forced kill of the ephemeral server backs up the lifeline.
- 2026-12-11: Containers that run a command other than the server launch the CLI's server
  ephemerally.
- 2026-12-28: `READY` no longer waits for provider data; the CLI asks the server for its status.
