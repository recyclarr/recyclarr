---
name: changelog
description: >-
  Use when deciding whether a change needs a `CHANGELOG.md` entry, adding, editing, or merging
  entries, choosing a Keep a Changelog section, phrasing deprecation or breaking-change notices,
  drafting Recyclarr release notes, or preparing `[Unreleased]` for a release. Triggers on "update
  the changelog", "add a changelog entry", "release notes", or any edit touching `CHANGELOG.md`.
  Not for commit types or scopes (see `commit-conventions`).
---

# Changelog Skill

The changelog tells users upgrading from the last release what changed for them. Readers run
Recyclarr but do not read its source.

## What Gets an Entry

One entry per deliverable a user would notice: a feature, an improvement, or a fix. Commits, PRs,
and branches do not map to entries; several can form one entry, and many form none.

Before writing, read `[Unreleased]`:

- If an entry already covers the same feature or problem, reword that entry to include the change.
  Do not add a second entry.
- A feature the last release lacks gets one entry, however many tickets, sessions, or commits build
  it. Later work on it rewords that entry or adds nothing, even when that work is a capability in
  its own right.
- If a user would not notice the change, add nothing. Examples: diagnostic or log detail, API
  reference wording that leaves behavior unchanged.
- A change to how output looks (a screen's layout, console formatting) gets an entry only when a
  user who knew the old version would look for something in the wrong place or do a task the old
  way. Say what they now find or do. Polish gets no entry: spacing, alignment, colors, widths, or
  text that now wraps or ends in an ellipsis.
- Check older sections or `git grep <term> <last-tag>`: Added describes something the last release
  lacked; Changed, Deprecated, Removed, and Fixed describe behavior it had.

A breaking change is one entry covering everything that follows from it.

When preparing `[Unreleased]` for a release, check every entry against this skill, not only new
ones.

## Choosing a Section

- **Added**: a capability that did not exist before
- **Changed**: intended behavior now works differently
- **Fixed**: behavior that differed from what docs, decision records, tests, or earlier entries
  describe now matches them
- Use Changed when nothing shows whether the old behavior was intended.

Only Changed and Removed entries can be **BREAKING** (a major version). A Fixed entry that stops
behavior users relied on says what to use instead.

## CHANGELOG Format

File: `CHANGELOG.md`

Section order: Added, Changed, Deprecated, Removed, Fixed, Security

Entry format: `- Area: Description (#NNN)`

```markdown
### Fixed

- Sync: Crash while processing quality profiles (#720)
```

## Choosing an Area

The area names where the user notices the change, not the code that changed. Use the narrowest area
that covers everyone who notices: a client's area when only its users notice, the shared area when
every client would describe the change the same way. Use only these areas:

- **Sync**: what a sync changes in Sonarr or Radarr and the problems it reports, however it was
  started
- **Config**: instance configuration, whether written in YAML or entered in the web UI
- **Settings**: `settings.yml`
- **Server**: startup, command-line options, environment variables, access control for every client,
  scheduled syncs, guide updates, and server diagnostics
- **API**: what callers of the HTTP API notice: endpoints, request and response shapes, error codes,
  and the API reference page
- **Web UI**: browser screens, interactions, and sign-in
- **CLI**: `recyclarr` commands, their options, and their output
- **Notifications**, **Logs**, **Docker**, **Helm**: those outputs and deployment artifacts

## Rules

- Entries under "Fixed" should not start with "Fixed"
- An entry says what changed and, when it is not obvious, the one effect the reader will notice. It
  fits on two lines (about 200 characters); only breaking, Deprecated, and Security entries may run
  longer. How it works, timings, limits, fallbacks, and edge cases belong in the docs.
- MUST NOT take length or detail from existing entries; many predate this limit.
- Include a GitHub issue reference `(#NNN)` at the end of the entry when an issue exists.
- Sort entries within each section by user impact, breaking changes first.
- A Deprecated entry states what is deprecated and what to use instead, and nothing else. Switching
  steps (which settings or external systems to update) and the removal release belong in the
  upgrade guide.

## No Implementation Details

Write the symptom or behavior in the user's terms. If a reader would need the source code to
understand a term (library, type, or method names, internal architecture, HTTP status codes,
exception types, source paths), restate it.

```markdown
# BAD
- Config: NullReferenceException when quality_profiles section is empty
- Sync: Pipeline transaction phase fails to persist custom format mappings to cache

# GOOD
- Config: Crash when quality_profiles section is empty
- Sync: Custom format changes not saved between syncs
```

## Breaking Changes Format

Required for any release with breaking changes:

```markdown
## [X.0.0] - YYYY-MM-DD

This release contains **BREAKING CHANGES**. See the [vX.0 Upgrade Guide][breakingX] for required
changes you may need to make.

[breakingX]: https://recyclarr.dev/guide/upgrade-guide/vX.0/

### Changed

- **BREAKING**: Description of breaking change
```

When a release links an upgrade guide, its breaking and removed entries name only what changed.
Migration steps, replacement settings, and rationale belong in the guide, not the entry.

## Removed Features Wording

Check if deprecation was in a prior release:

```bash
git log --oneline --diff-filter=A -- "path/to/deprecation" | tail -1
git tag --contains <sha> | rg '^v[0-9]'
```

- **Tags exist**: "The deprecated `X` has been removed."
- **No tags**: "The `X` option has been removed. Use `Y` instead." (omit the replacement when an
  upgrade guide covers it)
