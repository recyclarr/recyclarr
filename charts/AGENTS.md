# Helm Chart

## Values

Every value is a public contract: once released, removing it takes a deprecation and a major
version.

- Hard-code a setting that has one right answer for Recyclarr. Expose a value only when users'
  clusters or needs differ.
- The proposer of a value carries the burden of proof, whoever they are. Before adding or approving
  one, name a real situation where a user needs something other than the default, and check that
  every allowed setting works with how the chart runs Recyclarr. Judge each value in a contribution
  separately; leave out any that fails. A safe default, a standard Kubernetes field, or another
  chart exposing it is not a reason.
- Before changing a default or hard-coded field, check that Kubernetes accepts the change on an
  existing release. When it rejects the change, treat it as breaking.

## Deprecating a value

- Keep it working. Start its `values.yaml` comment with `Deprecated:` and the version that removes
  it, and set `deprecated: true` in its `@schema` block.
- Warn in `templates/NOTES.txt` when a release uses the deprecated setting, with a link to the
  migration steps. Cover the warning in `tests/notes_test.yaml`.
- Flux and Argo CD users generally do not see `NOTES.txt`, so the wiki and the commit message, which
  the changelog is written from, MUST state the deprecation and its replacement too.

## Removing a value

- Call `fail` with the migration steps when a release still sets a removed value in a way that no
  longer works.
- Keep the key in the schema; otherwise schema validation rejects it first with a generic error.
