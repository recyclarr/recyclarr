# ADR-039: The server serves the web UI

- **Scope:** `src/Recyclarr.Server` static file hosting, release packaging, `Dockerfile`

## Context

The web UI (ADR-038) builds to static files: HTML, JavaScript, and CSS. Something must serve them to
the browser, and the browser must reach the API. Users run Recyclarr as one container or one process
today. A UI served from a different origin than the API needs CORS configuration and a second
deployment unit.

## Decision

The server MUST serve the built web UI from its API port, at the same origin as `/api`.

- The release builds the UI first and packages its files with the server, so each server version
  ships the UI built from the same commit.
- The UI calls the API with relative URLs; no API base URL is configured in the UI.
- Paths outside `/api` that match no file return the UI's `index.html`, so client-side routes load
  directly. Paths under `/api` never fall back to the UI.
- The UI files contain no secrets and are anonymous, like the other non-`/api` routes on the API
  port (ADR-027). Every API call the UI makes still requires authentication.

## Rejected Options

- A separate static host or container (for example nginx): a second deployment unit, CORS between UI
  and API, and a way for UI and server versions to drift apart.
- Serving the UI on the management port: that port is for probes and metrics and is often not
  published (ADR-029).

## Consequences

- The server release and Docker image grow by the size of the UI build.
- How the browser authenticates to the API is a separate decision (REC-210).

## History

- 2026-11-28: The server serves the web UI from its API port.
- 2026-11-29: The UI's API calls require authentication, not specifically the API key.
