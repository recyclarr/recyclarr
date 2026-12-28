# ADR-044: Minimal work before listening

- **Scope:** `src/Recyclarr.Server` startup, health probes, every feature that needs data loaded at
  startup

## Context

A server that is not listening cannot say why. Clients see a refused connection, the web UI is
missing, and an orchestrator restarts the process, which begins the same work again. Some startup
work depends on things the server does not control: a remote Git host, or a network folder that
stopped responding. Either can take minutes or never finish. Most of the server's features, such as
sign-in, settings, and sync history, do not need that work.

## Decision

Before listening, the server MUST do only what it needs to serve any request safely: settings,
sign-in, and its own database. Everything else runs after it listens, wherever its data lives, and
its failure MUST NOT stop the server.

- The test for new startup work is whether a request would be unsafe or wrong without it. "Most
  requests need it" is not enough.
- Until the work finishes, features that need its result say so, with an answer a client can tell
  apart from a failure. Features that do not need it keep working.
- Work that can block has a time limit that does not depend on that work, because a blocked file
  read cannot be cancelled.
- The same startup path serves long-running and ephemeral servers. A client that needs the result
  waits for it by asking the server.
- Health probes MUST NOT report on this work.

## Rejected Options

- Failing startup when provider data is missing: the server could recover on its own once the
  network returns, but a stopped one cannot, and its web UI cannot explain the problem.
- A readiness probe that fails until provider data is ready: Kubernetes then stops routing traffic
  to the pod, which hides the web UI and the message that explains the problem.
- Reading local files before listening and only downloading afterwards: a local path can be a
  network mount, so it can stall like a download.
- Waiting in the server until the result exists, then answering the request: clients and proxies
  time out first and report a connection error.

## Consequences

- A listening server is not proof that guides, instances, or syncs are available. Clients check for
  that separately.
- Every feature that depends on background startup work needs a "not ready" answer, and its UI needs
  a state for it.
- Invalid settings still stop startup, because the server cannot serve requests safely without them.

## History

- 2026-12-28: Only settings, sign-in, and the database come before listening.
