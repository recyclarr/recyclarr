#!/usr/bin/env bash
# Notarizes every binary in a directory. Credentials come from APPLE_ID, APPLE_PASSWORD, and
# APPLE_TEAM_ID.
# Usage: ci/notarize.sh <directory>
set -euo pipefail

dir="${1:?directory is required}"
credentials=(--apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID")

# Apple notarization requires a zip; tar first to preserve permissions.
tar -cvf recyclarr.tar -C "$dir" .
zip recyclarr.zip recyclarr.tar
result="$(xcrun notarytool submit --wait --no-progress -f json "${credentials[@]}" recyclarr.zip)"
rm recyclarr.zip recyclarr.tar

submission_id="$(jq -r .id <<<"$result")"
status="$(jq -r .status <<<"$result")"
echo "Submission ID: $submission_id"
echo "Status: $status"

# The log explains a rejection; it can lag behind the submission result.
for _ in {1..30}; do
  xcrun notarytool log "${credentials[@]}" "$submission_id" && break
  sleep 2
done

if [[ $status != Accepted ]]; then
  echo "Notarization failed with status: $status" >&2
  exit 1
fi
