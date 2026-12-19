# ADR-042: Instance identity by name, linked through an instance ID

- **Scope:** the server database, every record that refers to a Sonarr or Radarr instance, API
  routes and CLI selectors that name instances

## Context

Routes and CLI filters refer to instances by name, and sync job history records which instance each
job synced; sync state is kept per base URL, outside the database. API instances (ADR-041) can be
renamed, which would break every record that stores the old name. A YAML instance has no identity
except its name in the file, so a YAML rename looks the same as deleting one instance and adding
another.

## Decision

The name is the only instance identity outside the database. API routes, CLI selectors, and YAML use
it, and names are unique across both sources, ignoring case.

- The server keeps one instance table: one row per name, with an ID the server assigns. Database
  records that refer to an instance MUST link to that ID, not store the name. A request that names
  an instance looks up its ID first.
- Renaming an API instance changes the name on its row only; linked records keep their link.
- A YAML instance gets a row the first time the server loads it. A YAML rename gives the new name a
  new row.
- Rows for names that are no longer loaded stay, so their history keeps its link. A name that is
  loaded or created again takes back its row, whatever its source. The server cannot tell a returned
  instance from a new one with the same name, so it treats them as the same.

## Rejected Options

- Rewriting every record on rename: each new kind of record must join the rewrite, a missed one
  loses its link without an error, and a running sync writes under the old name.
- IDs written by users in YAML: extra work for users, and an optional field gives two identity
  paths.
- An ID derived from source and name: it changes whenever the name changes, so it adds nothing.
- Deleting rows for names that are gone: renaming back loses history, and the same name gets a new
  ID.

## Consequences

- A new instance that reuses a name inherits that name's sync job history.
- When sync state moves into the database and links to the ID, a new instance that reuses a name
  inherits sync state, not only history. Revisit the take-back rule then; matching on name and base
  URL is one option.
- Outside tools and bookmarks that address an instance by name break when it is renamed.

## History

- 2026-11-30: Names identify instances; database records link through a server-assigned ID.
