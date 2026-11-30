# Web UI

React, Vite, Tailwind, and shadcn/ui; Storybook is the component catalog. Run every command below
from `web/`.

## Design system

Build UI only from these sources; read them instead of guessing:

- UX rules: `src/guidelines/ux-rules.mdx` (Storybook: Guidelines/UX rules).
- Component catalog: `src/components/ui/` and `src/components/`, each with a `*.stories.tsx` beside
  it. When a page needs a component the catalog lacks, add it to the catalog with stories first.
- Theme tokens: `src/index.css`. Lint rejects raw colors, arbitrary values, and inline styles.
- Storybook MCP server (`storybook` in `.opencode/opencode.jsonc`): component docs and story preview
  URLs. It connects to the user's Storybook on port 6006 in every session.
  - MUST NOT start or restart Storybook; ask the user to.
  - Before work that needs it (MCP tools, preview URLs, visual checks), confirm port 6006 responds;
    otherwise stop and ask the user to start it.
  - After changing `.storybook/` or Storybook dependencies, stop and ask the user to restart it.

Load the `web-ui` skill for UI changes; it owns the build and visual check procedure.

## Checks

- `bun run lint`, `bun run typecheck`, `bun run build`, `bun run build-storybook`, and
  `bun run test` (every story in headless Chromium; needs no running Storybook). CI runs all of
  them.
- Format with `bun run format` (Prettier), not CSharpier.

## Editing this file

- Point to the source file; never copy its rules here.
- Keep this file short.
- When a referenced file moves, update its pointer here.
