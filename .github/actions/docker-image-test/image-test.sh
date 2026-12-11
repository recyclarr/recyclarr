#!/usr/bin/env bash
set -euo pipefail

# Inputs (environment):
#   IMAGE  locally loaded image to test

# With no config, a CLI that reached a server gets this answer; one that did not cannot connect.
readonly reached_server="No instances are configured"
readonly server=recyclarr-image-test

fail() {
  echo "::error::$1"
  echo "$2"
  exit 1
}

cleanup() {
  docker rm -f "$server" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# One-off run: the container runs no server, so the CLI must start its own. With no config the
# sync fails, and schedulers detect that only through the container's exit code.
if out=$(docker run --rm "$IMAGE" recyclarr sync 2>&1); then
  fail "One-off recyclarr sync exited 0 although the sync failed" "$out"
fi
[[ $out == *"$reached_server"* ]] || fail "One-off recyclarr sync did not start its own server" "$out"

# One-off containers never target another server, even one the user names
out=$(docker run --rm -e RECYCLARR_SERVER_URL=http://127.0.0.1:1 "$IMAGE" recyclarr sync 2>&1) || true
[[ $out == *"$reached_server"* ]] || fail "One-off recyclarr sync kept the user's server address" "$out"

# Bare v8-style arguments get a pointer to the supported forms
if out=$(docker run --rm "$IMAGE" sync 2>&1); then
  fail "Bare sync argument was not rejected" "$out"
fi
[[ $out == *"recyclarr sync"* ]] || fail "Bare sync rejection does not name recyclarr sync" "$out"

# docker exec in a server container reaches that server
docker run -d --name "$server" -e RECYCLARR_API_KEY=0123456789abcdef0123456789abcdef \
  "$IMAGE" >/dev/null
for _ in {1..60}; do
  docker exec "$server" wget -q --spider http://127.0.0.1:7983/livez 2>/dev/null && break
  sleep 5
done
out=$(docker exec "$server" recyclarr sync 2>&1) || true
[[ $out == *"$reached_server"* ]] || fail "docker exec recyclarr sync did not reach the server" "$out"
