#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# ///
"""Release helpers for the Prepare, Tag, and Recover Release workflows."""

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import date
from pathlib import Path
from typing import NoReturn

REPO_ROOT = Path(__file__).parent.parent.resolve()
CHANGELOG_PATH = REPO_ROOT / "CHANGELOG.md"
MAINLINE = "master"

UNRELEASED_HEADING = "## [Unreleased]"
VERSION_HEADING_RE = re.compile(r"^## \[(\d+\.\d+\.\d+)]")
UNRELEASED_LINK_RE = re.compile(r"^\[Unreleased]:\s+(.+)/compare/v.+\.\.\.HEAD$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")

# A word that reads as an ordered list marker at the start of a line, such as the end of "Sonarr
# version 4." The first alternative consumes code spans, where a backslash would be visible.
CODE_OR_LIST_MARKER_RE = re.compile(
    r"(`+).+?\1|(?<!\S)(?P<number>\d{1,9})(?P<end>[.)])(?= )"
)


def fail(msg: str) -> NoReturn:
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(1)


def succeeds(args: list[str]) -> bool:
    return subprocess.run(args, capture_output=True, cwd=REPO_ROOT).returncode == 0


def run(args: list[str], msg: str) -> str:
    """Run a subprocess and return its stripped stdout; exit with msg if it fails."""
    result = subprocess.run(args, capture_output=True, text=True, cwd=REPO_ROOT)
    if result.returncode != 0:
        fail(f"{msg}\n  {result.stderr.strip()}")
    return result.stdout.strip()


def resolve_version() -> str:
    """Return the release version from gitversion."""
    version = run(
        ["dotnet", "gitversion", "--show-variable", "MajorMinorPatch"],
        "dotnet gitversion failed",
    )
    if not SEMVER_RE.match(version):
        fail(f"gitversion returned unexpected value: {version!r}")
    return version


def parse_changelog(lines: list[str]) -> tuple[int, int, str | None]:
    """Find the Unreleased section boundaries and the previous version.

    Returns (unreleased_heading_index, next_version_heading_index, previous_version).
    next_version_heading_index points to the next ## [x.y.z] line, or len(lines) if none exists.
    """
    unreleased_idx: int | None = None
    next_heading_idx: int | None = None
    prev_version: str | None = None

    for i, line in enumerate(lines):
        if line.rstrip() == UNRELEASED_HEADING:
            unreleased_idx = i
            continue

        if unreleased_idx is not None and next_heading_idx is None:
            m = VERSION_HEADING_RE.match(line)
            if m:
                next_heading_idx = i
                prev_version = m.group(1)
                break

    if unreleased_idx is None:
        fail("CHANGELOG.md has no ## [Unreleased] section")

    if next_heading_idx is None:
        next_heading_idx = len(lines)

    return unreleased_idx, next_heading_idx, prev_version


def released_versions(lines: list[str]) -> list[str]:
    """Return the changelog's released versions, newest first."""
    return [m.group(1) for line in lines if (m := VERSION_HEADING_RE.match(line))]


def unreleased_has_content(lines: list[str], start: int, end: int) -> bool:
    """Check whether there are meaningful entries between the Unreleased heading and the next."""
    for line in lines[start + 1 : end]:
        stripped = line.strip()
        if stripped and not stripped.startswith("###"):
            return True
    return False


def extract_repo_url(lines: list[str]) -> str | None:
    """Derive the repository base URL from the existing [Unreleased] link reference."""
    for line in lines:
        m = UNRELEASED_LINK_RE.match(line.rstrip())
        if m:
            return m.group(1)
    return None


def transform_changelog(
    lines: list[str],
    unreleased_idx: int,
    version: str,
    prev_version: str,
    repo_url: str,
) -> list[str]:
    """Open a fresh Unreleased section above the new version and update the link references."""
    new_heading_block = [
        UNRELEASED_HEADING,
        "",
        f"## [{version}] - {date.today().isoformat()}",
    ]
    result = lines[:unreleased_idx] + new_heading_block + lines[unreleased_idx + 1 :]

    linked: list[str] = []
    for line in result:
        if not UNRELEASED_LINK_RE.match(line.rstrip()):
            linked.append(line)
            continue
        linked.append(f"[Unreleased]: {repo_url}/compare/v{version}...HEAD")
        linked.append(f"[{version}]: {repo_url}/compare/v{prev_version}...v{version}")

    while linked and not linked[-1].strip():
        linked.pop()
    linked.append("")
    return linked


def list_pending_runs(current_run_id: str) -> list[dict]:
    """Return in-progress or queued mainline runs, excluding the calling workflow run."""
    pending = []
    for status in ("in_progress", "queued"):
        output = run(
            ["gh", "run", "list", "--branch", MAINLINE, "--status", status]
            + ["--json", "databaseId,name"],
            "failed to query GitHub workflow runs",
        )
        pending += json.loads(output)

    return [r for r in pending if str(r["databaseId"]) != current_run_id]


def check_workflows() -> None:
    """Exit if the latest run of any workflow on the mainline failed.

    Pending runs are awaited first. Their individual outcome is not checked: a run can be
    cancelled because a newer push superseded it, and only the newest run of each workflow
    reflects the state of the mainline. Awaiting can start new runs (pushes landing meanwhile),
    so pending runs are re-queried until none remain.
    """
    current_run_id = os.environ["GITHUB_RUN_ID"]
    while pending := list_pending_runs(current_run_id):
        for r in pending:
            run(
                ["gh", "run", "watch", str(r["databaseId"])],
                f"failed to watch {r['name']} workflow run",
            )

    output = run(
        ["gh", "run", "list", "--branch", MAINLINE, "--limit", "20"]
        + ["--json", "conclusion,workflowName"],
        "failed to query GitHub workflow runs",
    )

    # Runs are newest first, so the first run of each workflow is its latest.
    latest_by_workflow: dict[str, dict] = {}
    for r in json.loads(output):
        latest_by_workflow.setdefault(r["workflowName"], r)

    failed = [
        f"  - {r['workflowName']} ({r['conclusion']})"
        for r in latest_by_workflow.values()
        if r["conclusion"] in ("failure", "timed_out", "cancelled")
    ]
    if failed:
        fail(f"latest workflow runs on {MAINLINE} have failures:\n" + "\n".join(failed))


def escape_list_markers(text: str) -> str:
    """Escape numbers that rumdl would take for a list item if wrapping put them at a line start.

    The release-notes action could not join such a line to the one before it.
    """
    return CODE_OR_LIST_MARKER_RE.sub(
        lambda m: rf"{m['number']}\{m['end']}" if m["number"] else m[0], text
    )


def render_entry(label: str, text: str, reference: str | None) -> str:
    suffix = f" ({reference})" if reference else ""
    body = f"{' '.join(text.split()).removesuffix('.')}{suffix}"
    return f"- {label}: {escape_list_markers(body)}"


def render_entries(output: dict, major: str) -> list[str]:
    """Render the write-changelog action's structured output as the lines of a release section."""

    def issue(entry: dict) -> str | None:
        return f"#{entry['issue']}" if entry["issue"] else None

    lines: list[str] = []
    if output["breaking"]:
        lines += [
            f"This release contains **BREAKING CHANGES**. See the [v{major}.0 Upgrade Guide]"
            f"[breaking{major}] for required changes you may need to make.",
            "",
            f"[breaking{major}]: https://recyclarr.dev/guide/upgrade-guide/v{major}.0/",
            "",
        ]

    for section in ("added", "changed", "deprecated", "removed", "fixed", "security"):
        entries = [
            render_entry("**BREAKING**", e["text"], issue(e))
            for e in output["breaking"]
            if e["section"] == section
        ]
        entries += [
            render_entry(
                e["area"],
                e["text"],
                e["advisory"] if section == "security" else issue(e),
            )
            for e in output[section]
        ]
        if entries:
            lines += [f"### {section.capitalize()}", "", *entries, ""]
    return lines


def add_entries() -> None:
    """Fill the empty Unreleased section from the write-changelog action's output on stdin."""
    output = json.load(sys.stdin)
    lines = CHANGELOG_PATH.read_text().splitlines()
    unreleased_idx, next_heading_idx, _ = parse_changelog(lines)

    if unreleased_has_content(lines, unreleased_idx, next_heading_idx):
        fail("## [Unreleased] must be empty before entries are written")

    major = resolve_version().split(".")[0]
    section = ["", *render_entries(output, major)]
    new_lines = lines[: unreleased_idx + 1] + section + lines[next_heading_idx:]
    CHANGELOG_PATH.write_text("\n".join(new_lines) + "\n")


def update_changelog() -> None:
    """Move the Unreleased entries under the version GitVersion resolves, then print it."""
    version = resolve_version()
    lines = CHANGELOG_PATH.read_text().splitlines()
    unreleased_idx, next_heading_idx, prev_version = parse_changelog(lines)

    if not unreleased_has_content(lines, unreleased_idx, next_heading_idx):
        fail("## [Unreleased] section has no entries")

    if prev_version is None:
        fail("CHANGELOG.md has no previous release to compare against")

    if version in released_versions(lines):
        fail(f"version {version} already exists in CHANGELOG.md")

    repo_url = extract_repo_url(lines)
    if not repo_url:
        fail("could not determine repository URL from [Unreleased] link reference")

    new_lines = transform_changelog(
        lines, unreleased_idx, version, prev_version, repo_url
    )
    CHANGELOG_PATH.write_text("\n".join(new_lines))
    print(version)


def verify_release_pr() -> None:
    """Check that a merged release pull request is safe to tag, then print its version.

    Reads HEAD_REF, PR_TITLE, and PR_NUMBER from the environment. The pull request must come from
    Prepare Release unchanged apart from CHANGELOG.md, and its version must not be tagged yet.
    """
    head_ref = os.environ["HEAD_REF"]
    version = head_ref.removeprefix("release/v")
    if not SEMVER_RE.match(version):
        fail(f"invalid release branch: {head_ref}")

    if os.environ["PR_TITLE"] != f"release: v{version}":
        fail(f"release title does not match v{version}")

    changed_files = run(
        ["gh", "pr", "diff", os.environ["PR_NUMBER"], "--name-only"],
        "failed to list release pull request files",
    ).splitlines()
    if changed_files != ["CHANGELOG.md"]:
        fail("a release pull request may only change CHANGELOG.md")

    resolved_version = resolve_version()
    if resolved_version != version:
        fail(
            f"GitVersion resolved {resolved_version}, but the release expects {version}"
        )

    lines = CHANGELOG_PATH.read_text().splitlines()
    unreleased_idx, next_heading_idx, changelog_version = parse_changelog(lines)
    if unreleased_has_content(lines, unreleased_idx, next_heading_idx):
        fail("## [Unreleased] must be empty after preparing a release")

    if changelog_version != version:
        fail(f"latest changelog version is {changelog_version!r}, expected {version}")

    if succeeds(["git", "rev-parse", "--verify", "--quiet", f"refs/tags/v{version}"]):
        fail(f"tag v{version} already exists")

    print(version)


def recovery_info() -> dict[str, str]:
    """Return the only release tag eligible to move to the mainline HEAD."""
    lines = CHANGELOG_PATH.read_text().splitlines()
    unreleased_idx, next_heading_idx, _ = parse_changelog(lines)
    if unreleased_has_content(lines, unreleased_idx, next_heading_idx):
        fail("## [Unreleased] must be empty to recover a release")

    versions = released_versions(lines)
    if len(versions) < 2:
        fail("CHANGELOG.md needs a released version and its predecessor to recover")

    version, previous_version = versions[0], versions[1]
    tag = f"v{version}"
    tags = run(
        ["git", "tag", "--list", "v*", "--sort=-version:refname"], "failed to list tags"
    ).splitlines()
    newest_tag = tags[0] if tags else "none"
    if tag != newest_tag:
        fail(f"latest changelog version {tag} is not the newest tag ({newest_tag})")

    tag_sha = run(["git", "rev-parse", f"{tag}^{{commit}}"], f"failed to resolve {tag}")
    head_sha = run(["git", "rev-parse", "HEAD"], "failed to resolve HEAD")

    if tag_sha == head_sha:
        fail(f"{tag} already points to the current {MAINLINE} commit")

    if not succeeds(["git", "merge-base", "--is-ancestor", tag_sha, head_sha]):
        fail(f"{tag} does not point to an ancestor of {MAINLINE}")

    return {
        "version": version,
        "previous_version": previous_version,
        "tag_sha": tag_sha,
        "head_sha": head_sha,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Release helpers for the release workflows."
    )
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument(
        "--check-workflows",
        action="store_true",
        help="wait for mainline workflow runs, then fail if the latest run of any failed",
    )
    modes.add_argument(
        "--add-entries",
        action="store_true",
        help="fill the empty Unreleased section from the write-changelog JSON on stdin",
    )
    modes.add_argument(
        "--update-changelog",
        action="store_true",
        help="move Unreleased entries under the next version; print the version",
    )
    modes.add_argument(
        "--verify-release-pr",
        action="store_true",
        help="validate the merged release PR named by HEAD_REF, PR_TITLE, and PR_NUMBER; "
        "print the version",
    )
    modes.add_argument(
        "--recovery-info",
        action="store_true",
        help="print JSON describing the release eligible for recovery",
    )
    args = parser.parse_args()

    if args.check_workflows:
        check_workflows()
    elif args.add_entries:
        add_entries()
    elif args.update_changelog:
        update_changelog()
    elif args.verify_release_pr:
        verify_release_pr()
    else:
        print(json.dumps(recovery_info()))


if __name__ == "__main__":
    main()
