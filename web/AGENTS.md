# Web UI

React, Vite, Tailwind, and shadcn/ui; Storybook is the component catalog. Run every command below
from `web/`.

## Design system

Build UI only from these sources; read them instead of guessing:

- UX rules: `src/guidelines/ux-rules.mdx` (Storybook: Guidelines/UX rules).
- Component catalog: each folder below is one Storybook section (mapping in `.storybook/main.ts`).
  Every component and page has a `*.stories.tsx` beside it; story files set no `title`. When a page
  needs a component the catalog lacks, add it to the catalog with stories first.
  - `src/components/ui/`: primitives, mostly shadcn/ui, with no knowledge of Recyclarr.
  - `src/components/`: Recyclarr parts used by more than one page or by the app frame.
  - `src/pages/`: one page per file. A page with parts of its own gets a folder holding the page,
    its parts, and their stories (`src/pages/instances/`).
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
- `tsc` is TypeScript 7 (`@typescript/native`). The `typescript` package is TypeScript 6 under an
  alias, because typescript-eslint and Storybook's docgen need its compiler API. Keep both until
  those tools support TypeScript 7.

## Editing this file

- Point to the source file; never copy its rules here.
- Keep this file short.
- When a referenced file moves, update its pointer here.
