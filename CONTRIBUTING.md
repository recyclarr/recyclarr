# Contributing

Thank you for your interest in contributing to Recyclarr! This document outlines the requirements
and expectations for all contributors.

## Contribution workflow

### Design before code

New features, behavior changes, configuration or schema changes, and architectural changes need an
issue with an approved design **before** you open a PR. PRs for these without prior approval will be
closed; this is not personal, and the PR can follow the discussion.

Bug fixes, small enhancements, and documentation fixes can go straight to a PR with a clear
description.

### Review expectations

Maintainers will ask questions about design choices and implementation details during review.
Contributors are expected to engage substantively with these questions.

### Issues describe problems, not solutions

Use an issue to report a problem or ask for something you want. Do not suggest a fix, code change,
or architecture, and do not let your AI agent add one. Maintainers decide how to solve it. Evidence
of the cause, such as a log entry or the line of code that fails, is welcome.

If you want to do the work yourself, say so in the issue. Wait for a maintainer to agree to the
request before you propose a design there.

### Templates

Fill in the pull request template or the matching issue form. The `gh` CLI and the GitHub API can
skip them, so if you or your AI agent use either one, include the same fields in the text.

## Contribution rules

These rules apply to everyone's pull requests, issues, and comments, including the maintainer's,
whether or not AI helped write them:

- **Review before you post.** Read, check, and edit everything first. Do not let an AI agent post
  anything you have not read.
- **Respect the reader's time.** Keep it short, specific, and plain.
- **Know your change.** Be ready to say what it does, why it is needed, and how you tested it.
- **Verify your claims.** Check a suspected cause against logs, code, or a reproduction. If you
  could not check it, say so.

Maintainers may close padded, generic, or unchecked submissions without a full review.

## AI use

You may use AI tools to contribute, and you do not need to disclose it. Recyclarr itself is
developed with AI assistance.

AI drafts tend to be long and generic, so edit them before you post. The [humanizer] skill can help
your AI agent write more plainly.

[humanizer]: https://github.com/blader/humanizer

### AI instructions

`AGENTS.md` holds the project's conventions, architecture, and coding standards. Most AI coding
tools read it, and it is also a quick introduction for human contributors. `.opencode/` adds
optional skills for [OpenCode] users; no tool is required.

[OpenCode]: https://opencode.ai

## Development Setup

1. Install [mise] and [Docker].
1. Run `mise install` in the repository root to install the tools in `.config/mise.toml`.
1. Run `pre-commit install`. The hooks run every formatter and linter on commit.
1. Use an editor with C# and [EditorConfig] support. A [CSharpier plugin][csharpier_plugins] with
   format on save is optional; the hooks format C# code too.

## Code Standards

Rules the hooks do not enforce:

- C# code must build with zero warnings. Compiler and analyzer diagnostics are errors; [CodeQL]
  scans for security issues.
- Commits must follow [Conventional Commits][commits]. `AGENTS.md` describes how to choose the type
  and scope.

## Running Recyclarr Locally

Start the Sonarr, Radarr, and notification services defined in `compose.yaml`:

```bash
mise run services
```

Run a CLI command. Without a configured server, the CLI starts a temporary server for the command:

```bash
dotnet run --project src/Recyclarr.Cli -- sync --preview
```

To work on the server or web UI, start the server with hot reload and the web UI dev server. This
also starts the `compose.yaml` services. Both servers run in the background as
[mise daemons](https://mise.jdx.dev/daemons.html); the command returns once they respond and prints
their URLs. Running it again starts only what is not running. mise sets a fixed development API key
and web UI sign-in (`dev`, `dev-password-0123`):

```bash
mise run dev
mise daemons logs server   # or web
mise run dev:stop
```

The web UI dev server shows web changes as you save them. The server also serves the web UI, but
from the last build. To update that copy, or after you switch branches or merge, rebuild everything
and restart both servers:

```bash
mise run dev:restart
```

Each Git worktree runs its own servers on its own ports with its own database, so several branches
can run at once. They share the `compose.yaml` services, which `mise run dev:stop` stops only after
the last worktree stops its servers.

Storybook, the web UI's component catalog, runs separately. This command starts it in the background
and prints its URL (<http://localhost:6006> outside a worktree). To restart Storybook, run the same
command again:

```bash
mise run web:storybook
mise daemons logs storybook
mise daemons stop storybook
```

Each push to `master` that changes the web UI publishes its Storybook to
<https://storybook.recyclarr.dev> once the Web UI checks pass.

### Testing Notifications

The Apprise service forwards notifications to the ntfy service. Add this to `settings.yml`, run a
sync, then open <http://localhost:8090/recyclarr>:

```yml
notifications:
  apprise:
    mode: stateful
    base_url: http://localhost:8000
    key: recyclarr
```

## Release Process

Recyclarr follows [Semantic Versioning][semver], using [GitVersion] to automatically version the
executable according to [Conventional Commits][commits] rules.

### Making a Release

1. Run the `Prepare Release` workflow from the GitHub Actions page using the `master` branch.
1. Review the changelog in the generated release pull request, correct it on that branch, and merge.

Claude writes the changelog in that workflow from every commit since the last release, following
[these instructions](.github/actions/write-changelog/instructions.md) and the
[Keep a Changelog][changelog] format. Do not edit `CHANGELOG.md` in other changes; describe what
users will notice in the commit message instead. The pull request also lists what to check and the
debatable changes Claude left out. Merging it creates the GitVersion release tag and starts the
release pipeline.

The workflow needs the `CLAUDE_CODE_OAUTH_TOKEN` secret, created with `claude setup-token`. The
token expires after one year.

If the tagged build needs an infrastructure or CI fix, push the fix to `master` and run the
`Recover Release` workflow. Recovery is only available for the newest tag when it has no GitHub
release and Unreleased remains empty. It keeps the changelog as merged, and the next release starts
from the moved tag, so add anything users will notice in the fix to that version's section by hand.

### Automated Release Process

The GitHub workflows handle:

1. Compiling .NET projects
1. Creating a [Github Release][release] with artifacts
1. Building and publishing Docker images to [Github Container Registry][ghcr] and
   [Docker Hub][dockerhub]
1. Sending notifications to the `#related-announcements` channel in the
   [TRaSH Guides Discord][discord]

## Additional Development Tasks

### Testing Discord Notifier

The notifier reads a published release through `gh`, so log in with `gh auth login` first. To
announce any release (`v9.2.0` here) to your test Discord webhook, run from the repository root:

```bash
TAG=v9.2.0 GITHUB_REPOSITORY=recyclarr/recyclarr \
  DISCORD_WEBHOOK=https://discord.com/api/webhooks/your_webhook_url \
  .github/actions/discord-notify/discord-notify.py
```

[mise]: https://mise.jdx.dev/
[Docker]: https://docs.docker.com/get-started/get-docker/
[CodeQL]: https://codeql.github.com/
[EditorConfig]: https://editorconfig.org/
[csharpier_plugins]: https://csharpier.com/docs/Editors
[commits]: https://www.conventionalcommits.org/en/v1.0.0/
[semver]: https://semver.org/
[GitVersion]: https://gitversion.net/
[changelog]: https://keepachangelog.com/en/1.0.0/
[release]: https://github.com/recyclarr/recyclarr/releases
[ghcr]: https://github.com/recyclarr/recyclarr/pkgs/container/recyclarr
[discord]: https://discord.com/invite/Vau8dZ3
[dockerhub]: https://hub.docker.com/r/recyclarr/recyclarr
