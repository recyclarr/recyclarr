#!/usr/bin/env bash
# Publishes every release executable for one runtime into a shared output directory, which
# downstream steps (smoke test, signing, archiving) treat as the release unit for that runtime.
# Requires the web UI build in web/dist.
# Usage: ci/publish.sh <runtime> [--output-dir DIR] [--configuration NAME] [--no-single-file]
#                      [--no-compress] [--ready-to-run]
set -euo pipefail

runtime="${1:?runtime is required}"
shift
output_dir="publish/$runtime"
configuration=Release
single_file=true
compress=true
args=()

while (($#)); do
    case "$1" in
        --output-dir) output_dir="$2"; shift ;;
        --configuration) configuration="$2"; shift ;;
        --no-single-file) single_file=false ;;
        --no-compress) compress=false ;;
        --ready-to-run)
            args+=(
                -p:PublishReadyToRunShowWarnings=true
                -p:PublishReadyToRunComposite=true
                -p:TieredCompilation=false
            )
            ;;
        *) echo "Unknown argument: $1" >&2; exit 1 ;;
    esac
    shift
done

# The server embeds the web UI build (ADR-039); a release without it would serve no UI.
if [[ ! -f web/dist/index.html ]]; then
    echo "web/dist/index.html is missing; build the web UI first (mise run web:build)" >&2
    exit 1
fi

if [[ $single_file == true ]]; then
    args+=(
        --self-contained=true
        -p:PublishSingleFile=true
        -p:IncludeNativeLibrariesForSelfExtract=true
    )
else
    args+=(--self-contained=false)
fi

if [[ $compress == true ]]; then
    args+=(-p:EnableCompressionInSingleFile=true)
fi

echo "Extra Args: ${args[*]}"

for project in src/Recyclarr.Cli src/Recyclarr.Server; do
    echo "> Publishing: $project"
    dotnet publish "$project" \
        --output "$output_dir" \
        --configuration "$configuration" \
        --runtime "$runtime" \
        "${args[@]}"
done
