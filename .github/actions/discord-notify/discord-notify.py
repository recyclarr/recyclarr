#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# ///
"""Announce a published release in Discord through a webhook.

Inputs (environment):
  TAG                tag of the published release
  GH_TOKEN           token that can read the release (optional locally when gh is logged in)
  DISCORD_WEBHOOK    Discord webhook URL; a secret, so it must never be printed
  GITHUB_REPOSITORY  owner/repo, set by Actions
"""

import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from typing import Any

# Discord rejects the message (HTTP 400) when an embed description is longer than this.
DESCRIPTION_LIMIT = 4096

# Primary color of the web UI's dark theme (oklch(0.74 0.12 165) in web/src/index.css).
EMBED_COLOR = 0x54C398

ICON_URL = (
    "https://github.com/recyclarr/recyclarr/blob/master/"
    ".github/actions/discord-notify/trash-icon.png?raw=true"
)

# Archives for these platforms are listed as downloads, in this order. The musl archives exist to
# build the Docker image and are not meant for direct download.
PLATFORM_NAMES = {"win": "Windows", "osx": "macOS", "linux": "Linux"}

ASSET_RE = re.compile(r"^recyclarr-(?P<platform>[\w-]+)-(?P<arch>[^-.]+)\.")
HEADING_RE = re.compile(r"^#{1,6} ")
BLOCK_START_RE = re.compile(r"^(#{1,6} |[-*+] |\d+\. |\[[^\]]+\]:)")
LINK_DEFINITION_RE = re.compile(r"^\[(?P<label>[^\]]+)\]:\s*(?P<url>\S+)\s*$")
REFERENCE_LINK_RE = re.compile(r"\[(?P<text>[^\]]+)\]\[(?P<label>[^\]]+)\]")
ISSUE_REF_RE = re.compile(r"(?<![\w/\[])#(?P<number>\d+)\b")
# prepare-release.py escapes numbers that could start a list, which joined lines no longer need.
ESCAPED_LIST_MARKER_RE = re.compile(r"(?<= )(\d{1,9})\\([.)])(?= )")


def fetch_release(repo: str, tag: str) -> dict[str, Any]:
    result = subprocess.run(
        ["gh", "api", "--method", "GET", f"repos/{repo}/releases/tags/{tag}"],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        sys.exit(f"Failed to read release {tag}: {result.stderr.strip()}")
    return json.loads(result.stdout)


def unwrap_lines(lines: list[str]) -> list[str]:
    """Join hard-wrapped continuation lines onto the line they continue.

    Releases up to v9.4.0 have notes wrapped at 100 characters, and a manual run can announce one
    again. Discord shows every line break, so a wrapped list item would display as two lines.
    """
    unwrapped: list[str] = []
    for line in lines:
        stripped = line.strip()
        continues_previous = (
            stripped
            and unwrapped
            and unwrapped[-1]
            and not HEADING_RE.match(unwrapped[-1])
            and not BLOCK_START_RE.match(stripped)
        )
        if continues_previous:
            unwrapped[-1] += f" {stripped}"
        else:
            unwrapped.append(line.rstrip())
    return unwrapped


def to_discord_markdown(notes: str, repo: str) -> str:
    """Convert GitHub release notes to the Markdown subset Discord renders."""
    # Discord has no reference-style links, so inline their URLs.
    definitions: dict[str, str] = {}
    lines: list[str] = []
    for line in notes.replace("\r\n", "\n").split("\n"):
        if match := LINK_DEFINITION_RE.match(line.strip()):
            definitions[match["label"].lower()] = match["url"]
        else:
            lines.append(line)

    # Discord already starts each line as its own paragraph and spaces out headings, so a blank
    # line only adds a gap on top of that.
    text = "\n".join(line for line in unwrap_lines(lines) if line)
    text = ESCAPED_LIST_MARKER_RE.sub(r"\1\2", text)

    def inline_reference(match: re.Match[str]) -> str:
        url = definitions.get(match["label"].lower())
        return f"[{match['text']}]({url})" if url else match[0]

    text = REFERENCE_LINK_RE.sub(inline_reference, text)
    return ISSUE_REF_RE.sub(
        lambda m: f"[#{m['number']}](https://github.com/{repo}/issues/{m['number']})",
        text,
    )


def fit_description(text: str, release_url: str) -> str:
    """Cut the notes at a line boundary when they exceed Discord's limit, linking the full notes."""
    if len(text) <= DESCRIPTION_LIMIT:
        return text

    suffix = f"\n*Truncated; [read the full release notes]({release_url}).*"
    kept: list[str] = []
    length = len(suffix)
    for line in text.split("\n"):
        length += len(line) + 1
        if length > DESCRIPTION_LIMIT:
            break
        kept.append(line)
    return "\n".join(kept).rstrip() + suffix


def download_fields(assets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    links: dict[str, list[str]] = {platform: [] for platform in PLATFORM_NAMES}
    for asset in assets:
        match = ASSET_RE.match(asset["name"])
        if match and match["platform"] in links:
            links[match["platform"]].append(
                f"[{match['arch']}]({asset['browser_download_url']})"
            )

    return [
        {
            "name": PLATFORM_NAMES[platform],
            "value": " \N{MIDDLE DOT} ".join(arch_links),
            "inline": True,
        }
        for platform, arch_links in links.items()
        if arch_links
    ]


def build_message(release: dict[str, Any], repo: str) -> dict[str, Any]:
    notes = to_discord_markdown(release["body"] or "", repo)
    embed = {
        "title": f"New Release {release['tag_name']}",
        "url": release["html_url"],
        "description": fit_description(notes, release["html_url"]),
        "color": EMBED_COLOR,
        "author": {
            "name": "Recyclarr",
            "url": f"https://github.com/{repo}",
            "icon_url": ICON_URL,
        },
        "fields": download_fields(release["assets"]),
        "footer": {"text": "Released"},
        "timestamp": release["published_at"],
    }
    return {"embeds": [embed]}


def send(webhook_url: str, message: dict[str, Any]) -> None:
    request = urllib.request.Request(
        webhook_url,
        data=json.dumps(message).encode(),
        headers={
            "Content-Type": "application/json",
            # Discord's edge rejects the default Python-urllib user agent.
            "User-Agent": "DiscordBot (https://github.com/recyclarr/recyclarr, 1.0)",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30):
            pass
    except urllib.error.HTTPError as error:
        sys.exit(
            f"Discord rejected the message: HTTP {error.code}: {error.read().decode()}"
        )


def main() -> None:
    repo = os.environ["GITHUB_REPOSITORY"]
    release = fetch_release(repo, os.environ["TAG"])
    send(os.environ["DISCORD_WEBHOOK"], build_message(release, repo))
    print(f"Announced {release['tag_name']} in Discord")


if __name__ == "__main__":
    main()
