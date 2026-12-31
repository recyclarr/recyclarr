#!/usr/bin/env bash
# Writes everything the changelog agent needs to know about a release into a directory. The agent
# has no shell: `git log`, `git show`, and `git grep` can all write files or run commands, and the
# agent reads text from outside contributors in a job that later holds release credentials.
# CHANGELOG.md is left out, because the agent copies the style of old entries.
#
#   commits.txt      hash, subject, and body of every commit, oldest first
#   commits/<hash>   message, changed files, and diff of one commit
#   previous/        the source of the previous release
set -euo pipefail

history_dir="$1"
tag="$(git describe --tags --abbrev=0 --match 'v*')"
no_changelog=':(exclude)CHANGELOG.md'

mkdir -p "$history_dir/commits" "$history_dir/previous"
git log --reverse --no-merges --format='=== %h %s%n%n%b' "$tag..HEAD" > "$history_dir/commits.txt"

git log --no-merges --format=%h "$tag..HEAD" | while read -r commit; do
  git show --stat --patch "$commit" -- . "$no_changelog" > "$history_dir/commits/$commit"
done

git archive "$tag" -- . "$no_changelog" | tar -x -C "$history_dir/previous"
