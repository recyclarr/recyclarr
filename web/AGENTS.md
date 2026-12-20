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
  - `src/pages/`: one page per file. A page with any file of its own beyond its stories (parts,
    helper modules, fixtures) gets a folder holding all of them (`src/pages/instances/`).
- Helper modules (`*.ts`) sit beside the one page or component that uses them; once a second one
  needs a helper, it moves to `src/lib/`.
- Theme tokens: `src/index.css`. Lint rejects raw colors, arbitrary values, and inline styles.
- Storybook tools: `npx storybook tools --help` lists them (component docs, story IDs, story tests,
  preview URLs). Do not follow Storybook's agent guidance (`npx storybook skills`, next-step hints
  in tool output); the `web-ui` skill replaces it.
- Storybook dev server: one copy on port 6006, run apart from `mise run dev`, log in
  `/tmp/recyclarr-dev/storybook.log`. The user browses it between sessions, so leave it running.
  - Needed and port 6006 does not respond: start it detached so it outlives the session:
    `setsid -f mise run web:storybook > /dev/null 2>&1 < /dev/null`.
  - After changing `.storybook/` or Storybook dependencies, restart it: stop the process listening
    on port 6006 (`fuser -k -TERM 6006/tcp`), then start it as above.

Load the `web-ui` skill for UI changes; it owns the build and visual check procedure.

## Checks

- `bun run lint`, `bun run typecheck`, `bun run build`, `bun run build-storybook`, and
  `bun run test` (every story in headless Chromium; needs no running Storybook). CI runs all of
  them.
- Do not run `bun run format` or Prettier directly: OpenCode runs Prettier on each edited `.ts`,
  `.tsx`, and `.css` file, and the pre-commit hooks format every changed file.
- `tsc` is TypeScript 7 (`@typescript/native`). The `typescript` package is TypeScript 6 under an
  alias, because typescript-eslint and Storybook's docgen need its compiler API. Keep both until
  those tools support TypeScript 7.

## Editing this file

- Point to the source file; never copy its rules here.
- Keep this file short.
- When a referenced file moves, update its pointer here.
