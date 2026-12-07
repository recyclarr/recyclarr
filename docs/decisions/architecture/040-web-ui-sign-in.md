# ADR-040: Web UI sign-in with server-stored sessions

- **Scope:** `src/Recyclarr.Server` browser authentication, `web/` sign-in, sign-in environment
  variables

## Context

The web UI is public static files served at the same origin as `/api` (ADR-039), so it cannot carry
the API key (ADR-027). People sign in to it with different setups: a single local user, an identity
provider such as pocket-id or Authelia, or no sign-in on a network the operator already restricts
(ADR-032). Some operators run a forward-auth proxy that passes the user name in a plain header, but
the server cannot tell whether a request came through that proxy. The server stores its state in its
own database, and a persistent server must keep sessions across restarts.

## Decision

A browser signs in once and then holds an opaque session token in a cookie; the server stores the
session and decides how long it lives.

- Sign-in creates a session: a random 256-bit token. The server stores only the token's SHA-256
  hash, with the user name, creation time, and last use. The browser gets the token in an
  `HttpOnly`, `SameSite=Lax` cookie with no expiry date. The server MUST NOT give the browser access
  tokens, refresh tokens, or the API key.
- A session ends when it goes unused for the session lifetime, when the user signs out, or when the
  identity it was issued for is no longer configured. Each use restarts the idle count; there is no
  maximum age. `RECYCLARR_AUTH_SESSION_DAYS` sets the lifetime in whole days (default 30, at least
  1). The lifetime applies to existing sessions.
- `/api` accepts a session wherever it accepts the API key (ADR-027). A request that uses a session
  and does anything other than read MUST carry `Sec-Fetch-Site: same-origin`; otherwise it gets
  403. `SameSite=Lax` alone still lets sibling subdomains send the cookie.
- Sign-in modes:
  - Local user: one username and password, read at startup. The password has 12 to 128 characters
    and the username at most 64; the fixed maximums let sign-in refuse longer input without
    revealing the configured lengths. A server that starts with a different username or password
    ends every session.
  - OIDC: sign-in through an identity provider.
  - No-auth: no sign-in for the UI or the API, turned on by `RECYCLARR_AUTH_DISABLED=true`. The
    server ignores any API key or session a request carries, and logs a warning at every startup. A
    request that changes data and that a browser marks as sent from another site, including a
    sibling subdomain, gets 403; a request without `Sec-Fetch-Site` (not a browser) passes.
    `GET /api/v1/auth/sign-in-options` lists only `none`.
  - Local user and OIDC MAY both be on. No-auth excludes every other mode; setting both stops the
    server at startup.
  - With no mode configured, the server starts and the UI explains how to configure one.
  - `GET /api/v1/auth/sign-in-options` lists the modes that are on; the sign-in page shows what that
    list names. New modes and their options are additive values there.
- The server MUST NOT accept a user identity from a request header that a proxy sets. Users behind a
  forward-auth proxy sign in through OIDC.
- Failed sign-ins are limited across all clients, not per client: after 10 failures within one
  minute, every sign-in attempt gets 429 until the minute passes. Each failure is logged as a
  warning.
- Sign-in settings are environment variables with the `RECYCLARR_AUTH_` prefix. A secret also has a
  `_FILE` variant with the rules of `RECYCLARR_API_KEY_FILE` (ADR-027). An invalid setting stops the
  server at startup with a fatal error.
- An ephemeral server (ADR-010) offers no sign-in mode and ignores the sign-in variables.
- The cookie has no `Secure` attribute: the server serves plain HTTP and the operator owns TLS
  (ADR-032).

## Rejected Options

- Access and refresh tokens held by the browser: page scripts can read them, and revoking one needs
  short expiry plus a refresh flow. A same-origin cookie session gets the same result with server
  revocation.
- ASP.NET cookie authentication: it encrypts the session into the cookie with data protection keys,
  which the server would have to persist and rotate, and a stored session already gives revocation.
- Identity headers from a forward-auth proxy (`Remote-User` and similar): any client that reaches
  the server without the proxy can set them. Proxies replace only the headers they are told to copy,
  and several apps and proxies had critical advisories for exactly this bypass.
- Signed identity tokens from proxies: each vendor uses its own header, keys, and claims, and those
  operators can use OIDC instead.
- The API key typed into the sign-in page: it spreads a full-access machine secret into browsers.
- A per-client failure limit: behind a reverse proxy every request comes from the proxy's address.
- A password hash in the environment variable: harder to set up, and the variable is already a
  secret.
- A second setting that confirms no-auth mode: the variable already says what it does, so a
  confirmation adds a step and no safeguard.
- Checking an API key in no-auth mode when a request sends one: the mode would still reject some
  requests, and a stale key in a CLI configuration would break its commands.

## Consequences

- The server database holds sessions; deleting it signs everyone out.
- Anyone who can reach the server can keep the user from signing in by failing sign-ins
  continuously.
- Changing the password or the session lifetime needs a restart.
- Each new mode adds its variables under `RECYCLARR_AUTH_` and a value in the sign-in options.

## History

- 2026-11-29: Browser sign-in with server-stored sessions; local user first.
- 2026-12-06: No-auth mode: one variable, credentials ignored, cross-site requests refused.
