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
  and does anything other than read MUST carry the `X-Recyclarr-Web-UI` header, which the web UI
  adds to every request; otherwise it gets 403. `SameSite=Lax` alone still lets sibling subdomains
  send the cookie. A page can add a custom header only to requests to its own origin unless the
  server allows it through CORS, which it never does, so the header proves the web UI sent the
  request. It works over plain HTTP and behind any reverse proxy.
- A request that a browser sent without that header, and that would sign the browser in or change
  data without a session, gets 403. Browsers mark such requests with `Origin` or `Sec-Fetch-Site`;
  clients that are not browsers send neither and pass.
- Each session records the sign-in mode that created it, and each mode keeps a salted hash of the
  identity it signs users in as. A server that starts with a different identity for a mode, or with
  the mode off, ends that mode's sessions only.
- Sign-in modes:
  - Local user: one username and password, read at startup. The password has 12 to 128 characters
    and the username at most 64; the fixed maximums let sign-in refuse longer input without
    revealing the configured lengths. Its identity is the username and password.
  - OIDC: the authorization code flow with PKCE against one identity provider, as a confidential
    client.
    - Setting any `RECYCLARR_AUTH_OIDC_` variable turns it on and requires the issuer, client ID,
      client secret, and redirect address. The redirect address is the callback's public address,
      because behind a reverse proxy the server cannot know it; it must end in the callback path. A
      plain `http` issuer is allowed.
    - At most one allowed user, by subject or by email; an email matches only when the provider
      marks it verified. With neither set, any user the provider accepts signs in: limiting who may
      use a client is the provider's job. The identity is the issuer, client ID, and allowed user,
      so rotating the client secret keeps sessions.
    - Starting sign-in records the attempt in memory for 10 minutes, at most 100 at once, and ties
      it to the browser with a short-lived `HttpOnly` cookie scoped to the callback address. An
      attempt works once. A restart drops attempts in progress.
    - The callback lives outside `/api`, because a browser opens it and the operator registers its
      address with the provider, so an API version change must not move it (ADR-011). Its earlier
      address inside `/api/v1` keeps working until the next major version; a redirect address that
      still names it is a deprecation warning, not an error.
    - The callback is a `GET`, because the provider controls that redirect: the one exception to
      reads never changing data. The attempt cookie protects it instead of the web UI header. It
      always redirects to the web UI's sign-in page, never to an address from the request, and names
      the failure reason there.
    - The server checks the ID token (signature, issuer, audience, lifetime, nonce) and requires
      user info, when the provider has it, to describe the same subject. The session takes the
      user's display name from the provider; no provider token reaches the browser or the database.
    - A session does not follow the provider after sign-in: disabling the user there does not end
      it, and signing out does not sign out at the provider.
    - The server starts when the provider is unreachable; only sign-in fails.
    - An optional automatic redirect sends the sign-in page straight to the provider. It is allowed
      only when OIDC is the only mode, and the page does not follow it after a failed sign-in or a
      sign-out.
  - No-auth: no sign-in for the UI or the API, turned on by `RECYCLARR_AUTH_DISABLED=true`. The
    server ignores any API key or session a request carries, and logs a warning at every startup.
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

- Requiring `Sec-Fetch-Site: same-origin` on browser requests that change data: browsers send that
  header only to HTTPS and localhost addresses, so every write from a UI opened over plain HTTP
  fails.
- Comparing `Origin` with `Host` when `Sec-Fetch-Site` is missing: a reverse proxy that rewrites
  `Host` makes every write fail, and fixing that needs a setting for the public address.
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
- ASP.NET's OIDC handler: it signs in through cookie authentication and data protection, rejected
  above.
- An OIDC server library such as OpenIddict for the client side: it keeps its own state in its own
  tables, and the server needs only one flow. Microsoft's IdentityModel libraries read discovery,
  cache and rotate signing keys, and check tokens; the server adds only the flow around them.
- A setting that hides the local sign-in form: the form's API would still accept the credentials. To
  offer only OIDC, leave the local user unset.
- Requiring an allowed user, an allowed-groups setting, or a startup warning when OIDC has no
  allowed user: providers already limit each client to chosen users or groups, so these repeat the
  provider's job, and a warning fires on every correct setup that limits access there.
- Storing OIDC attempts in the database: an attempt lives minutes, and losing it at a restart costs
  one more click.

## Consequences

- The server database holds sessions; deleting it signs everyone out.
- Anyone who can reach the server can keep the user from signing in by failing sign-ins
  continuously.
- Changing the password or the session lifetime needs a restart.
- Each new mode adds its variables under `RECYCLARR_AUTH_` and a value in the sign-in options.
- With OIDC on, anyone who can reach the server can fill the attempt store and delay others' single
  sign-on for up to 10 minutes.
- A user removed at the identity provider keeps a Recyclarr session until it goes unused for the
  session lifetime or the operator changes the allowed user.

## History

- 2026-11-29: Browser sign-in with server-stored sessions; local user first.
- 2026-12-06: No-auth mode: one variable, credentials ignored, cross-site requests refused.
- 2026-12-06: OIDC sign-in; sessions belong to the sign-in mode that created them.
- 2026-12-08: OIDC without an allowed user no longer logs a startup warning.
- 2026-12-17: Browser writes need a web UI header instead of `Sec-Fetch-Site`, so plain HTTP works.
- 2026-12-19: The OIDC callback moves outside `/api`; its `/api/v1` address is deprecated.
