#!/usr/bin/env bash
# Writes the names of a build's dev image and chart to GITHUB_OUTPUT (see action.yml).
#
# Only master gets real versions. SemVer orders prerelease labels alphabetically, so a version like
# 9.4.1-renovate-x.1 would outrank 9.4.1-master.7 and a version range following master would install
# it. Every 0.0.0 version sorts below the releases, so such a range never selects one.
set -euo pipefail

# The key must be valid as both a Docker tag and a SemVer prerelease identifier.
key=$(printf '%s' "$BRANCH" | tr -c '0-9A-Za-z-' '-')
# Docker tags cannot start with "-" and SemVer rejects numeric identifiers with leading zeros; a
# letter prefix avoids both.
[[ $key =~ ^[A-Za-z] ]] || key="b-$key"
# OCI tags allow 128 characters; the chart tag adds the "0.0.0-" prefix.
key=${key:0:120}

image_tag=$key
chart_version="0.0.0-$key"
if [[ $GITHUB_REF == refs/heads/master ]]; then
    # On a release's own commit GitVersion returns the plain release version. Publishing that to the
    # dev feeds would outrank that release's prereleases and escape the cleanup's master rules.
    if [[ $VERSION != *-master.* ]]; then
        echo "::error::No dev version for master: GitVersion returned '$VERSION'." \
            "A release commit has no dev build; use the release."
        exit 1
    fi
    image_tag=$VERSION
    chart_version=$VERSION
fi

{
    echo "branch-key=$key"
    echo "image-tag=$image_tag"
    echo "chart-version=$chart_version"
} >> "$GITHUB_OUTPUT"
