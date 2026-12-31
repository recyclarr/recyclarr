#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# ///
"""Verify published binaries start: the CLI reports a version, and the server logs its address and
serves the web UI."""

import argparse
import json
import os
import queue
import stat
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

STARTUP_TIMEOUT_SECONDS = 30

# The smallest guide data the server accepts: every resource list is empty.
GUIDES_METADATA = """\
{
  "json_paths": {
    "radarr": { "custom_formats": [], "qualities": [], "naming": [],
      "custom_format_groups": [], "quality_profiles": [] },
    "sonarr": { "custom_formats": [], "qualities": [], "naming": [],
      "custom_format_groups": [], "quality_profiles": [] }
  }
}
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("publish_dir", type=Path)
    publish_dir: Path = parser.parse_args().publish_dir

    # Windows binaries carry an .exe suffix; Unix binaries have none.
    suffix = ".exe" if os.name == "nt" else ""
    cli = publish_dir / f"recyclarr{suffix}"
    server = publish_dir / f"recyclarr-server{suffix}"

    if os.name != "nt":
        for binary in (cli, server):
            binary.chmod(binary.stat().st_mode | stat.S_IRUSR | stat.S_IXUSR)

    version = subprocess.run(
        [cli, "--version"], capture_output=True, text=True, check=True
    ).stdout.strip()
    print(f"Recyclarr CLI started successfully: {version}")

    with tempfile.TemporaryDirectory(prefix="recyclarr-smoke-") as config_dir:
        smoke_server(server, Path(config_dir))


def write_offline_config(config_dir: Path) -> None:
    """Replace the default git resource providers with local directories.

    The server downloads the default TRaSH Guides after it starts. This test checks only that the
    published binaries start, so it must not depend on GitHub or wait for a download to stop.
    """
    guides = config_dir / "guides"
    templates = config_dir / "templates"
    guides.mkdir()
    templates.mkdir()
    (guides / "metadata.json").write_text(GUIDES_METADATA, encoding="utf-8")
    # JSON strings are valid YAML scalars and escape Windows path separators.
    (config_dir / "settings.yml").write_text(
        f"""\
resource_providers:
  - name: guides
    type: trash-guides
    path: {json.dumps(str(guides))}
    replace_default: true
  - name: templates
    type: config-templates
    path: {json.dumps(str(templates))}
    replace_default: true
""",
        encoding="utf-8",
    )


def smoke_server(server: Path, config_dir: Path) -> None:
    write_offline_config(config_dir)
    env = os.environ | {
        # The server refuses to start without an API key of at least 32 characters.
        "RECYCLARR_API_KEY": "smoke-test-api-key-0123456789abcdef",
        "RECYCLARR_CONFIG_DIR": str(config_dir),
    }
    process = subprocess.Popen(
        [server, "--urls=http://127.0.0.1:0"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
    )

    # A reader thread lets the main loop enforce the startup deadline while waiting for lines.
    lines: queue.Queue[str | None] = queue.Queue()
    threading.Thread(target=read_lines, args=(process, lines), daemon=True).start()

    # The server logs to stdout, so keep consumed lines to report why it failed.
    output: list[str] = []
    deadline = time.monotonic() + STARTUP_TIMEOUT_SECONDS
    try:
        while (remaining := deadline - time.monotonic()) > 0:
            try:
                line = lines.get(timeout=remaining)
            except queue.Empty:
                break
            if line is None:
                fail("Recyclarr server exited before startup", output)
            output.append(line)
            # Redirected stdout makes the server log JSON; it logs its API address once ready.
            if '"message_template":"API listening on {Address}"' in line:
                print(f"Recyclarr server started successfully: {line}")
                check_web_ui(json.loads(line), output)
                return
        fail(
            f"Recyclarr server did not start within {STARTUP_TIMEOUT_SECONDS} seconds",
            output,
        )
    finally:
        process.kill()
        process.wait()


def check_web_ui(listening: dict, output: list[str]) -> None:
    """A release server serves the web UI it embeds, including at a page URL (ADR-039)."""
    address = find_value(listening, "Address")
    if not isinstance(address, str):
        fail("Recyclarr server logged no API address", output)
    for path in ("/", "/instances"):
        try:
            with urllib.request.urlopen(f"{address}{path}", timeout=10) as response:
                content_type = response.headers.get_content_type()
                body = response.read().decode("utf-8", errors="replace")
        except urllib.error.URLError as error:
            fail(f"Web UI request for {path} failed: {error}", output)
        if content_type != "text/html" or '<div id="root">' not in body:
            fail(
                f"Web UI request for {path} returned no UI page ({content_type})",
                output,
            )
    print(f"Recyclarr server serves the web UI at {address}")


def find_value(node: object, key: str) -> object:
    """The first value stored under key anywhere in a parsed JSON log event."""
    if isinstance(node, dict):
        if key in node:
            return node[key]
        children = list(node.values())
    elif isinstance(node, list):
        children = node
    else:
        return None
    for child in children:
        if (value := find_value(child, key)) is not None:
            return value
    return None


def read_lines(
    process: subprocess.Popen[str], lines: "queue.Queue[str | None]"
) -> None:
    assert process.stdout is not None
    for line in process.stdout:
        lines.put(line.rstrip("\n"))
    lines.put(None)


def fail(message: str, output: list[str]) -> None:
    sys.exit("\n".join([f"{message}:", *output]))


if __name__ == "__main__":
    main()
