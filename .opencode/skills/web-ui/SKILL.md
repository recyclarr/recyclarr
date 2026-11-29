---
name: web-ui
description: >-
  Use when building, changing, or reviewing the web UI under `web/`: pages, catalog components,
  stories, styles, or theme tokens. Triggers on "build a screen", "add a page", "new component",
  "fix the layout", "check the UI", or Storybook and screenshot work.
---

# Web UI

Build UI from the design system named in `web/AGENTS.md`, then prove every changed state against
the UX rules in screenshots. A passing build does not prove the UI is correct.

## Build

1. Read `web/AGENTS.md`, then read the UX rules file it names in full.
2. Start Storybook in the background (`mise run web:storybook`) unless it already serves port
   6006. Use the Storybook MCP tools (`docs-list`, `docs-show`) to choose catalog components and
   their props before writing markup.
3. List every state the UX rules require for the screen, including states the request omits.
   Build each one; when a state needs a component the catalog lacks, add that component to the
   catalog with stories first. Never defer a required state for that reason.
4. Give each changed state of a page or component its own story, so the check below can render
   it.

## Visual check

Use the Playwright CLI from `web/`; run `bunx playwright-cli --help` once for commands. Save
screenshots under the session temp directory with `--filename`, never in the repository.

1. Get story IDs from the MCP tool `stories-find-by-component` or `docs-list`.

2. Open the first story, then use `goto <url>` for the rest. Without local Chrome, see
   `bunx playwright-cli --help install-browser`.

   ```sh
   bunx playwright-cli open --browser chrome \
     "http://localhost:6006/iframe.html?id=<story-id>&viewMode=story"
   ```

3. Wait for the story to render after each `open` or `goto`; an early screenshot shows only a
   spinner:

   ```sh
   bunx playwright-cli run-code \
     "async page => { await page.locator('#storybook-root > *').first().waitFor() }"
   ```

4. At widths 360, 768, and 1280 (`resize <width> 900`):
   - Confirm `eval "() => document.documentElement.scrollWidth - innerWidth" --raw` prints `0`;
     anything else means the page scrolls sideways.
   - Take a screenshot and read it.

5. Repeat in the light theme: append `&globals=theme:light` to the URL (dark is the default).

6. For hover and keyboard focus, use `hover <ref>` and `press Tab`, with refs from `snapshot`.

7. Compare each screenshot against every UX rule that applies to it. Fix each failure and repeat
   the check for that state.

8. Run `bunx playwright-cli close`.

## Finish

Run the checks in `web/AGENTS.md`. Report the stories checked and any UX rule a screen still
fails; never report a failing state as done.
