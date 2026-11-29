# ADR-038: React web UI in the `web/` folder

- **Scope:** `web/`, the web UI's toolchain and libraries

## Context

Recyclarr gets a browser UI on top of the server API. Coding agents write most of its code from
plans and specs, with little human code review, so the stack must be one agents write well and the
automated checks can verify. A comparison built the same screen from one spec in Blazor WebAssembly
with MudBlazor, Blazor WebAssembly with Fluent UI Blazor, and React with shadcn/ui, and ran one
Playwright suite against each (REC-205). React passed every test on the first run with no compile
errors and downloaded 0.13 MB against about 3.2 MB for Blazor. MudBlazor needed three compile fix
rounds and a startup fix. Fluent UI Blazor exposes roles through element internals, which Playwright
role and label locators cannot see, so most of the suite could not run against it.

## Decision

The web UI is a React single-page app in TypeScript, kept in a top-level `web/` folder with its own
`package.json`.

- Build and tooling: Vite, Bun (package manager and script runner), ESLint, and Prettier.
  `web/package.json` scripts define the UI's commands; mise installs Bun and exposes those scripts
  as repository tasks that call them, so each command has one definition.
- Components and styling: shadcn/ui on Tailwind CSS. shadcn copies component source into the
  project; design changes edit that source and the theme tokens instead of replacing the library.
- Routing: TanStack Router. Server data: TanStack Query.
- API client: Orval generates TypeScript types and TanStack Query hooks from the server's OpenAPI
  spec. The UI MUST NOT hand-write request or response types that the spec defines.
- Forms and validation: React Hook Form with Zod.
- Tests: Vitest for logic. Storybook stories are the page and component tests: Storybook's Vitest
  add-on runs every story in Chromium, runs its interaction steps, and fails the story on any
  accessibility violation. Tests find elements by role and label, so a component that hides its role
  from them fails review.
- Page stories that call the API mock it with MSW (`msw-storybook-addon`), one set of handlers per
  story, so every page state stays viewable in Storybook with fake data.
- A library added later meets the same criteria as these: wide use (agents have seen it), active
  releases, and no conflict with the tests' role-and-label locators. Prefer one that ships agent
  guidance (docs index, MCP server, or skills).

## Rejected Options

- Blazor WebAssembly: shares C# with the server, but agents produced more compile errors, the
  repository's compiler settings broke it at startup, and the first load is about 25 times larger.
- Fluent UI Blazor (web components): automated tests cannot locate its controls by role or label.
- `src/` for the UI: the repository keeps `src/` for C# projects, and a separate top-level folder
  keeps JavaScript and .NET tooling apart.
- Playwright tests against the running app: stories already cover each page state in a real browser.
  Add them when the app has routing and real API data, which stories do not exercise.
- Screenshot comparison (committed baselines or a hosted service): while the UI changes in most
  tasks, it mostly reports intended changes that someone must accept. Revisit when the UI is stable
  and unintended visual changes reach `master`.
- npm: Bun installs packages and runs scripts faster, in one tool.
- A separate repository: an API change and the UI change it requires would land in different pull
  requests, and the UI would need its own release process.

## Consequences

- Contributors and CI need Bun in addition to the .NET SDK.
- CI runs lint, type checks, the builds, and the story tests for `web/` on every push and pull
  request that changes it; Renovate updates its packages.
- The project owns the shadcn component source it adds and updates it with the shadcn CLI.

## History

- 2026-11-28: React with shadcn/ui and TanStack in a top-level `web/` folder.
- 2026-11-29: Stories replace Playwright as the page tests; MSW mocks the API in stories.
