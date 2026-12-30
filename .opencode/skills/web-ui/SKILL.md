---
name: web-ui
description: >-
  Use when planning, building, changing, testing, or reviewing the web UI under `web/`: UI specs,
  pages, catalog components, stories and their play-function tests, styles, or theme tokens; and
  before suggesting or judging a layout, interaction, or interface text in chat.
  Triggers on "build a screen", "add a page", "new component", "fix the layout", "check the UI",
  "write a UI spec", "story test", or Storybook and screenshot work.
---

# Web UI

Build UI from the design system named in `web/AGENTS.md`, then prove every changed state against
the UX rules in screenshots. A passing build does not prove the UI is correct.

## Start

Read `web/AGENTS.md`, then read the UX rules file it names in full.

## Spec

The spec is part of the plan the user reviews and approves (`planning` skill). Before approval,
write markup only for layout mockups the user asks to compare; they are throwaway, and the look
workstream deletes them. The spec sets the scope. Per screen, panel, or dialog, it lists:

- For a new page: its address, the sidebar page that owns it (UX rules, Navigation), and every
  page that links to it.
- The question the screen answers, and a text layout sketch (`txt` block) of each distinct
  layout that answers it first, showing its fields, controls, and actions in place (UX rules,
  Page shape).
- Every state in scope, including each action's own states: running, succeeded, failed, and any
  confirmation step. Ask the user, before submitting the plan, about each state the UX rules
  require that the request omits, and about actions users of that screen would likely expect
  but the request omits.
- The data each state shows, and its source: sample data in the page, or MSW handlers per story
  for a page that calls the API.
- Error cases: failed load, invalid input, failed action. Sample data simulates each failure
  that a real server could return, so its state can be built and tested.
- One observable acceptance outcome per state, each mapped to the story that proves it.

When the UX rules do not settle a layout, wording, or interaction question, get published guidance
(design systems, usability research) through the `researcher` before choosing. Once the user
approves a choice that other screens will meet, add it to the UX rules, without the sources.

A new or changed UX rule applies to every existing page and catalog component, not only the ones in
scope. In the same work, search all of them for violations and fix each one.

Make "Build the look" the plan's first workstream, ahead of server, API, and behavior work, so the
user reviews the UI in Storybook before other implementation starts. Stories mock any planned API
with MSW. When the look cannot come first, the plan's order of work says why.

## Build the look

Build what each state looks like before its behavior, and get the user's review before going on.
Catalog changes and the pages that use them are one workstream with one review stop: the user
reviews each page built from its final parts, on sample data in the API's real response shapes,
so later work adds behavior without changing what the user saw.

1. Update the catalog first: add or change each component the spec needs, with its stories,
   before any page uses it. Choose components with Storybook's `docs show`. Never defer a spec
   state because the catalog lacks a component.
   - Before adding a UI piece, search the catalog and the existing pages for pieces with the same
     role (an alert, a list row, a header), even when content, controls, or severity differ.
     Extend the closest with a data parameter. Add a new component only when extending would
     change a look the user reviewed, and give that reason in the review stop. When a page holds
     the piece, move it into the catalog and use it in both places.
   - Catalog components take data, not markup or styling, so every use looks the same. When
     merging variants, keep the look the user already reviewed; ask when it is unclear which.
   - A function that only turns data into another component's props is not a component; keep it
     beside the data, in the hook or helper that owns it.
   - When the catalog owns a role, add a lint rule that stops pages from building it from the
     primitive directly (`eslint.config.js`).
   - Describe what each component with stories is for and when to use it in a JSDoc comment on
     the component, shadcn files included; re-add it when the shadcn CLI overwrites a file. The
     Storybook docs tools read neither `parameters.docs.description` nor a comment above a CSF 4
     `meta` (storybookjs/storybook#36315).

2. Cover each state in the spec with a story, implementing only the behavior needed to reach it:
   - Write CSF 4 (`preview.meta`, `meta.story`), even where Storybook's own docs show CSF 3.
   - A component that calls the API gets its data from MSW handlers added with `msw.use()` in
     `beforeEach` (`parameters.msw` does not work in CSF 4), never from a running server.
   - When a file's stories set mocks in `beforeEach` or show content fixed to the window (panels,
     dialogs, a fixed sidebar), set `docs: { story: { inline: false, height } }` on its meta:
     inline Docs stories share one mock API and one window. Set `height` to fit the tallest story
     (`720px` for full pages). Leave other files inline, where Docs controls keep working.
   - Name each story for the state or variant it shows: the most common one first, the rest in the
     spec's state order. Only a first story that shows the normal state and has no more exact name
     is `Default`. When stories are alternatives of one kind (services, statuses, modes), every one
     has its own name, the first included.
   - A story belongs to the component whose behavior produces its state: a part's own states
     (validation, running, failure) go in the part's stories; its parent's stories cover what the
     parent does with it, such as opening it and the parent after its result.

3. Sort every story; one that fits neither kind is deleted:
   - **Visible:** shows a screen clearly different from the other visible stories of its file and
     of the parts it shows. It opens on that screen and stays there, because opening a story runs
     its `play`: set the screen up with args or mock data. When only an action reaches it (an open
     menu, a refused save), `play` takes just those steps, with `fill` (`src/lib/story-queries.ts`)
     instead of typing. After that, only assertions and clicks that leave the screen as it is.
   - **Hidden:** tests behavior no other story tests, such as an undo, a second save, or a rule
     that decides what shows. Add `tags: ["behavior"]` (`.storybook/main.ts`), which hides it while
     `bun run test` still runs it. Write tags as literals; Storybook reads them without running
     the file. A check of fixed wording alone is not behavior.

   Every `play` must also pass on a much slower machine:
   - After each action, wait for the result the user would see before the next action. Lint bans
     fixed waits; the time limit is set once, in `.storybook/preview.tsx`.
   - When the component can miss an event while it renders, send the event again inside the
     `waitFor` that checks its result. Repeat only events that are safe to repeat, such as pointer
     moves, not clicks or keys.

   When a page has variants worth comparing, give its stories a folder named after it, as in
   `src/pages/quality-profiles/profile-page/`: one file per variant with only the screens that
   differ, one for states any variant can have, and one for hidden stories.

4. Run the visual check below.

5. Stop for the user's review. List every visible story added, changed, or removed, each
   with its Storybook URL and what to look at, and only count the hidden ones. Apply feedback,
   repeat the visual check for affected states, and continue only after the user approves.

## Build the behavior

1. Implement the behavior the spec defines. Connect the screen to the app only when the API it
   calls is on `master` or merges with it; until then it stays in Storybook (`feature-delivery`
   skill).
2. Assert each acceptance outcome in a `play` function, finding elements by role and label. Sort
   the new and changed stories again as in "Build the look", step 3.
3. Call the API only through the generated client. The server's HttpOnly cookie carries the
   session: never put credentials or tokens in `localStorage`, `sessionStorage`, script-readable
   cookies, or URLs. Password fields set `autocomplete`.
4. If this work changes how a reviewed state looks, stop for review again as above.

## Visual check

Use the Playwright CLI from `web/`; run `bunx playwright-cli --help` once for commands. Save
screenshots under the session temp directory with `--filename`, never in the repository.

1. Get story IDs from Storybook's `stories changed`, `stories find-by-component`, or
   `docs list --withStoryIds true`.

2. Open the first story, then use `goto <url>` for the rest. Take Storybook's URL from
   `mise daemons urls`; each worktree has its own port. Without local Chrome, see
   `bunx playwright-cli --help install-browser`.

   ```sh
   bunx playwright-cli open --browser chrome \
     "<storybook-url>/iframe.html?id=<story-id>&viewMode=story"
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

7. Compare each screenshot against every UX rule that applies to it, then read it as a first-time
   user who hovers over nothing: what each label refers to, which item each control acts on, where
   each group ends, and what the user has changed must all be clear. The answer to the screen's
   question must stand out before any sentence is read. Fix each failure and repeat the check for
   that state.

8. Run `bunx playwright-cli close`.

## Finish

Run the checks in `web/AGENTS.md`; `bun run test` fails on a failed `play` step or an
accessibility violation, so fix the component rather than turn the check off. Report the stories
checked and any UX rule a screen still fails; never report a failing state as done.
