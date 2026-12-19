# ADR-011: HTTP API route conventions

- **Scope:** every HTTP endpoint in `src/Recyclarr.Server/Features/`

## Context

The server exposes data with different owners and lifecycles: TRaSH Guides data, the user's Sonarr
and Radarr instances, and Recyclarr's own sync jobs. A flat namespace would let `GET` return guide
data while `DELETE` on the same path changed an instance. Some operations neither read nor write
stored state (testing a connection), and some outlive a request (a sync runs for 10-60 seconds). The
committed OpenAPI spec and the generated client bind to the URLs, so a URL mistake becomes a client
API mistake, and fixing it later breaks clients.

## Decision

Routes under `/api` MUST fit this grammar and the rules below; URLs placed outside `/api` (see
Supporting rules) follow the protocol that opens them instead. The OpenAPI spec, not this record,
lists the current routes.

```txt
/api/{version}/{category?}/{noun}[/{id}][/{verb}]
```

- **Version** is a path segment (`/api/v1/...`). The API version is independent from the application
  semver. Path versioning keeps per-version OpenAPI specs and clients unambiguous, and matches the
  `/api/v3/...` shape users already know from Sonarr/Radarr.
- **Categories** group nouns by data owner (for example, `sync/`). A category never resolves: its
  own path returns 404. Categories never nest; needing one inside another signals a modeling error.
  A value from a closed, server-defined set may follow a category to pick a variant (for example,
  `guide/{service}/`); it is not an item ID.
- **Nouns** are things the server keeps that clients read or change later. A noun is a collection
  when more than one can exist: plural, items addressed by a unique key (a server-assigned ID or a
  unique name). Otherwise it is a singleton: singular, with no ID. A noun may nest under an item
  (`/{noun}/{id}/{noun}`) when the item owns it.
- **Naming** is kebab-case. Collections are plural nouns and actions are base-form verbs, so a word
  that is both (`test`, `tests`) is never ambiguous. An action and a nested noun under the same noun
  never share a name.

### Actions

An operation that does not read or write one noun's stored state is an action, reached with
`POST /{noun}/{verb}` or `POST /{noun}/{id}/{verb}`. Routes MUST NOT invent a noun for an operation
that stores nothing just to avoid a verb in the URL; such a noun has no state to `GET` later.

- **Actions use POST only, and nothing else POSTs to an ID position.** `POST /{noun}` creates an
  item, `POST /{noun}/{x}` always runs action `x`, and every other method on `/{noun}/{x}` addresses
  item `x`. An item whose user-chosen ID equals an action name therefore stays reachable.
- **Host an action on the noun whose state it changes**, or on the noun of its main input when it
  changes nothing. A collection action acts on its payload (an unsaved item, or items the payload
  names), never implicitly on every item.
- **Data about a thing is a noun; doing something is an action.** A read-only computation worth
  caching or linking is a `GET` on a nested noun. Otherwise it is an action, even when it changes
  nothing.
- **An action finishes within its request.** An operation that outlives the request, or whose result
  someone reads later, is a job: `POST` to a jobs collection returns 202 with a `Location` header,
  and clients poll the job item. A sync job returns the cumulative instance progress snapshot
  defined by ADR-018, so a slow or skipped poll loses no current state; there is no SSE. "Is a sync
  running" is answered by the jobs collection, never by a singleton status resource.

### Supporting rules

- **No DELETE with a request body.** Bulk deletion happens per item; the client sends one DELETE per
  item. RFC 9110 gives DELETE bodies no defined semantics and intermediaries may drop them.
- **Placement follows the consumer.** `/api` holds the versioned contract that programs call (JSON
  requests and responses, generated clients, API version rules). URLs a browser opens directly (UI
  pages, the API reference, sign-in redirect targets) live on the API port outside `/api`: they stay
  stable but carry no API version, so a version bump never moves a URL that an operator registered
  elsewhere. Operational endpoints live on the management port.
- **Probes and metrics are not API routes.** They live on the management port (ADR-029), outside
  this grammar, the OpenAPI spec, and the generated client, so API version bumps never move them.
- **Errors** follow RFC 9457 Problem Details on every endpoint, with coded problems (ADR-043).
- **Collections return summaries.** A collection response is an object that wraps its item array, so
  paging or metadata can be added without a breaking change. Items carry only the fields list
  consumers need, plus a stable id that a `/{id}` route can use later. Name item DTOs
  `*SummaryResponse` so the full-resource name stays free for the `/{id}` representation. Adding
  summary fields is additive; removing them is breaking.

## Rejected Options

- Flat namespace under `/api`: unrelated resources share URLs and instance addressing is unsolved.
- A noun for an operation that stores nothing (a `connection-tests` collection): it promises state
  that no client can read later, and its `GET` and `DELETE` have nothing to address.
- A verb route that starts a long-running operation (`POST /sync/run`): the result is read after the
  request ends, so it needs a job item to read it from.
- Colon actions (`/{noun}/{id}:{verb}`): needed only for an action reached by `GET` or a `POST` on
  an ID route, which no route requires. Adopt them only for such a case, and then convert every
  action at once.

## Consequences

- Each URL identifies one thing with one owner; `GET` and `DELETE` on a path act on the same thing.
- A new action never hides an item, provided the router matches by method before it prefers a
  literal segment over an ID. A collection with user-chosen IDs and actions needs a test that an
  item named like an action stays reachable.
- URLs are longer, and the CLI loops for bulk deletes.
- The category and action rules are not enforced by code; they live here and in the `http-server`
  skill.

## History

- 2026-07-24: Adopt versioned domain namespaces, job resources, and health outside `/api`.
- 2026-09-17: Job resource returns the cumulative instance snapshot from ADR-018.
- 2026-09-26: Collections return wrapped summary items.
- 2026-10-16: Resource model matched to implemented routes.
- 2026-10-17: Health moves from `/health` to the management port (ADR-029).
- 2026-11-29: Route placement follows the consumer: `/api`, browser URLs, or the management port.
- 2026-12-01: Operations that store nothing are POST actions on their host noun; the route list
  moves to the OpenAPI spec.
