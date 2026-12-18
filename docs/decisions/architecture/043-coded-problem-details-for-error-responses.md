# ADR-043: Coded Problem Details for error responses

- **Scope:** `src/Recyclarr.Server/Api/` (error responses), every endpoint that reports an error

## Context

Clients that show errors in another language need a stable identifier and the values behind each
error, not English text. Error responses used ASP.NET's validation Problem Details type, whose
`errors` member maps each input to plain strings, so it has no place for a code, and the framework
owns its schema. Model binding and validation library defaults also put their own wording on the
wire, including C# type names, which ADR-016 forbids for results.

## Decision

Every error response MUST be a Recyclarr-owned RFC 9457 Problem Details type that lists each problem
with a code. No framework or library type, code, or text may reach a client.

- `problems` holds one entry per problem: `field` (the wire name of the request input, absent when
  the problem concerns no single input), `code`, `detail` (English fallback text), `links`, and
  optional `data` (the values a client needs to word the problem itself).
- `detail` MUST NOT contain a web address. Documentation pages about a problem go in `links`, a list
  of title and address, always present and empty when there are none, so each client decides how to
  show them (a titled link in the web UI, the full address in plain-text output). It is a list even
  when one page suffices, because turning a single value into a list later needs a duplicate member
  or a new API version.
- Codes follow the contract rules of outcome codes (ADR-016): strings, published with their meanings
  and data schemas in the OpenAPI document, additive to add and breaking to remove or reshape.
- A failure with no published code (model binding, a library rule default) MUST go out as a generic
  Recyclarr problem; the library text goes to the server log only.
- Every request validation rule MUST name a published code; a test enforces this.
- `type` stays absent until a problem needs semantics beyond its status code and codes.
- A member that clients of a released version read keeps its shape. A replacement is added beside
  it, the old member is marked deprecated in the OpenAPI document, and it is removed only in a major
  release. Example: `errors` keeps its Recyclarr 9.0 shape beside `problems`.

Clients share the contract only through the OpenAPI document; each client owns its wording.

## Rejected Options

- Keep the framework type and add codes beside it: its schema and wording stay outside Recyclarr's
  control, and its members cannot be deprecated.
- Server-side translation by `Accept-Language`: the server must carry every language, and a client
  cannot word a problem to fit its own layout.
- Change `errors` in place to coded entries: clients of the released version fail to read the whole
  response.
- A wording catalog shared by the CLI and the web UI: different languages and stacks; worth it only
  when more than one client translates.
- Addresses inside `detail`, or Markdown links in it: every client must parse text to find them, and
  a plain-text client cannot show a title without losing the address.

## Consequences

- An endpoint reports an error through a published code, never a bare string.
- Each problem goes out twice, in `problems` and `errors`, until the next major release removes
  `errors`.
- Responses with no body (unknown route, wrong method, unsupported media type) are outside this
  type.

## History

- 2026-12-02: Error responses use a Recyclarr-owned Problem Details type with coded problems.
- 2026-12-17: Documentation links travel in each problem's `links` list, never in `detail`.
