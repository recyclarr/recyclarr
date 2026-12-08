#!/usr/bin/env bash
# Runs a Recyclarr server that shares nothing mutable with the developer's own (mise run dev):
# - config: a copy of RECYCLARR_CONFIG_DIR without its logs, state, or lock
# - ports: free API and management ports; the built-in schedule is off
# - build: a separate artifacts path, so it never races dotnet watch in the same checkout
# --web also starts a Vite dev server whose /api proxy targets this server.
# Stopping the script stops its processes and deletes the sandbox directory.
#
# Ceiling: the port settings are appended to the copied settings.yml, so a source settings.yml
# with its own top-level `server:` block is rejected. Replace the append with a YAML merge then.
set -euo pipefail

with_web=false
for arg in "$@"; do
    case "$arg" in
    --web) with_web=true ;;
    *)
        echo "usage: $0 [--web]" >&2
        exit 2
        ;;
    esac
done

source_dir="${RECYCLARR_CONFIG_DIR:?run through mise so RECYCLARR_CONFIG_DIR is set}"
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
settings_text="$(<"$source_dir/settings.yml")"
if [[ $'\n'"$settings_text" == *$'\nserver:'* ]]; then
    echo "error: $source_dir/settings.yml has a server: block; the sandbox cannot set ports" >&2
    exit 1
fi

sandbox="$(mktemp -d -t recyclarr-sandbox.XXXXXX)"
config_dir="$sandbox/config"
mkdir "$config_dir"

pids=()
cleanup() {
    if ((${#pids[@]})); then
        kill "${pids[@]}" 2>/dev/null || true
        wait "${pids[@]}" 2>/dev/null || true
    fi
    rm -rf "$sandbox"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

for entry in "$source_dir"/*; do
    case "$(basename "$entry")" in
    logs | state | *.lock) continue ;;
    esac
    cp -R "$entry" "$config_dir/"
done

read -r api_port management_port web_port < <(python3 -c '
import socket
sockets = [socket.socket() for _ in range(3)]
for s in sockets:
    s.bind(("localhost", 0))
print(*(s.getsockname()[1] for s in sockets))
')

cat >>"$config_dir/settings.yml" <<EOF

server:
  port: $api_port
  schedule:
    enabled: false
  management:
    port: $management_port
EOF

# The dev OIDC settings redirect to mise run dev's web port; http/auth.checks.http expects none.
unset "${!RECYCLARR_AUTH_OIDC_@}"
export RECYCLARR_CONFIG_DIR="$config_dir"
export RECYCLARR_SERVER_URL="http://localhost:$api_port"

dotnet build "$repo_dir/src/Recyclarr.Server" --artifacts-path "$sandbox/build" -v quiet
# Run the built executable itself so stopping this script stops the server process directly.
"$sandbox/build/bin/Recyclarr.Server/debug/recyclarr-server" &
pids+=($!)

if $with_web; then
    (cd "$repo_dir/web" && bun run generate)
    (cd "$repo_dir/web" && exec bun node_modules/vite/bin/vite.js --port "$web_port" --strictPort) &
    pids+=($!)
fi

echo "Sandbox: $sandbox"
echo "RECYCLARR_SERVER_URL=$RECYCLARR_SERVER_URL"
echo "Management URL: http://localhost:$management_port"
if $with_web; then
    echo "Web UI: http://localhost:$web_port"
fi

wait -n
