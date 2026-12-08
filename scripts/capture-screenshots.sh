#!/usr/bin/env bash
# Captures the web UI screenshots for the README and the wiki as WebP files in
# /tmp/recyclarr-screenshots. Copy the ones you need into place by hand.
# Playwright saves only PNG or JPEG, so ffmpeg converts each PNG to WebP.
set -euo pipefail

cd "$(dirname "$0")/../web"

out=/tmp/recyclarr-screenshots
work="$out/png"
rm -rf "$out"
mkdir -p "$work"

bun run build-storybook --quiet
bun scripts/capture-screenshots.ts "$work"

for png in "$work"/*.png; do
    webp="$out/$(basename "${png%.png}").webp"
    ffmpeg -loglevel error -y -i "$png" -c:v libwebp -quality 90 "$webp"
    echo "$webp"
done
rm -rf "$work"
