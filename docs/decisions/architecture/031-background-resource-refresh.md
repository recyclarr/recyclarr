# ADR-031: Background resource refresh

- **Scope:** `src/Recyclarr.Server/Resources/`, `src/Recyclarr.Core/ResourceProviders/`, every
  reader of guide data in the server

## Context

A persistent server runs for weeks, but git resource providers were fetched only at startup, so
guide data aged without bound. An ephemeral server fetched every git provider on every CLI command,
which made each command wait for the network. A download can stall for as long as the remote host
keeps the connection open. A sync or guide request reads many provider files over its life, so they
must not change under it. Template includes come from providers, so the resolved configuration
depends on provider data too.

## Decision

One resource coordinator MUST be the only writer of provider data, state files, and the published
snapshot. A snapshot holds the guide index (the guide files of each resource type) and the
configuration resolved against it.

### Refresh

- The first load runs after the server listens (ADR-044). A persistent server asks for a refresh on
  a short fixed tick. Readers MUST NOT fetch provider data; no request or sync waits for the
  network.
- Each round of downloads has one fixed time limit. Reaching it is a failed update.
- A git provider is fetched when it has no fetch state, its source identity (clone URL plus
  requested references) changed, or its last successful fetch is older than a fixed age. A failed
  fetch is retried only after a shorter fixed delay. Neither interval is a setting.
- Fetch state lives beside the cache directory, outside the data that resource loading reads and
  outside what a cache rebuild deletes.

### First load

- Provider data is loading, ready, or unavailable. It never returns to loading, and later updates
  never interrupt readers.
- When every git provider has saved data from its configured source, the server waits only a short
  fixed time for updates, then uses the saved data and lists each slow update as a server diagnostic
  (ADR-035). A slow network must not delay a sync that saved data can serve.
- When a provider has no data, or its data came from another URL or reference, the wait is the
  download time limit. Syncing the old source's data right after a user changed the source would
  apply settings the user no longer wants. If the download fails, the old data is still used.
- When a provider still has no data after that, provider data is unavailable: requests that need it
  are refused, and a persistent server keeps retrying. Syncing with some of the providers could
  apply incomplete settings.
- The limits are the same for every launch model, and none of them is a setting.

### Locking

- A reader-writer lock guards provider data. Every scope that reads guide data, such as a guide
  request or a sync run, MUST hold one read lease for its whole life and read only that lease's
  snapshot.
- A download MUST NOT hold the lock or change files that readers use. Only putting the new data in
  use takes the write lock.
- A refresh MUST NOT wait for the write lock. A waiting writer blocks new readers, which would stall
  guide requests behind a long sync. When readers hold the lock, the finished download is kept and a
  later tick puts it in use without downloading again.
- An ordinary update fetches into the existing repository. A first download, or a repair (the cache
  size limit and the corrupt-repository retry), builds a complete copy beside the live one and swaps
  it in, so a failed repair keeps the old data.
- A killed server MUST leave at least one complete copy of the last good data on disk. The next
  start restores it before anything reads it.

### Validation and rollback

- Each source can mark its data good and revert to the last good data. Git marks the good commit
  with a ref, which also keeps its objects alive across shallow fetches. A copy replaced by a repair
  stays on disk until the new data is marked good.
- Each updated provider is checked on its own: the configuration is resolved against its new data.
  An update that makes a valid instance invalid is reverted; updates from other providers in the
  same tick are kept, marked good, and published. Guide data is shared by every instance, so a
  provider update is never applied to only some instances.
- An instance counts as invalid when it does not load, for example when its include names a template
  that a provider update removed. Guide content that a sync cannot use, such as a removed custom
  format, is reported by the sync, not rolled back.
- Each tick also checks the configuration inputs (ADR-019). When they changed, a failed resolve is
  attributed to the configuration: provider updates from that tick are reverted without blame.

## Rejected Options

- Refreshing on the request path when data is stale: the request that finds stale data pays for the
  fetch.
- A new directory for every refresh: each refresh downloads the full shallow clone again. Readers
  that keep using an old directory need reference-counted cleanup. Repairs are rare enough to pay
  for a full download, and the write lock leaves no reader on the old copy.
- Git worktrees sharing one repository: old worktree heads keep objects alive, and a repair of the
  shared repository breaks the live worktree.
- Downloading under the write lock: a stalled download would block every guide request and new sync
  until its time limit.
- Waiting for the update however long it takes when saved data exists: a stalled host would delay
  every CLI command by the full download limit.
- A warm ephemeral server shared by CLI commands: see ADR-010.

## Consequences

- Guide data in a persistent server is at most one fetch age plus one tick old while the network is
  reachable.
- An ephemeral server fetches only when the cache is stale.
- Edits to local provider directories appear only after the next git refresh or a restart.
- A repair temporarily needs disk space for two copies.
- An ephemeral server stops an unfinished download when its command ends. A connection that always
  needs longer than the short wait keeps using saved data, with the diagnostic.
- Readers that hold the lock on every tick postpone new data; current traffic makes this unlikely.

## History

- 2026-10-21: Refresh provider data in the background with a TTL, guard it with a reader-writer
  lock, and revert updates that make the configuration invalid.
- 2026-11-05: Check configuration inputs on each tick and attribute failures to changed inputs.
- 2026-11-30: Check and revert each provider update on its own, against each instance (ADR-019).
- 2026-12-19: Of the refresh work, only fetching provider data is barred from readers.
- 2026-12-28: Download outside the lock, swap in repaired copies, and load provider data after the
  server listens, with time limits for using saved data.
