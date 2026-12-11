#!/usr/bin/env bash
set -euo pipefail

# Container arguments are a command to run; without any, the image runs recyclarr-server.
#
# Recyclarr 8 took bare CLI arguments (`sync`), which would now fail with a bare "not found" from
# tini, so they get a pointer to the two supported forms instead.
case "${1:-}" in
sync | list | delete | config | migrate | state | -*)
  cat >&2 <<EOF
Name the executable to run a Recyclarr CLI command. To run it once in a new container:

  docker run <image> recyclarr $*

To run it in a container that runs the server:

  docker exec <container> recyclarr $*

See https://recyclarr.dev/guide/installation/docker/#one-off
EOF
  exit 1
  ;;
esac

# The Dockerfile points RECYCLARR_SERVER_URL at this container's server so `docker exec` commands
# reach it. A container that runs another command has no server there, so the CLI must start its
# own instead. One-off containers do not send commands to a server elsewhere.
command=${1:-}
if [[ "${command##*/}" != recyclarr-server ]]; then
  unset RECYCLARR_SERVER_URL
fi

exec "$@"
