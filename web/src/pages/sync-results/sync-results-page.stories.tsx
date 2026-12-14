import type { StoryContext } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
import {
  FAULTED_JOB,
  FAULTED_RESULTS,
  finishedJob,
  INTERRUPTED_JOB,
  INTERRUPTED_RESULTS,
  JOB_ID,
  jobAnsweredByProxy,
  jobGone,
  jobUnreachableOnce,
  loadingJob,
  NOTHING_CHANGED_RESULTS,
  OTHER_JOB_ID,
  PARTIAL_RESULTS,
  resultsFailOnce,
  RUNNING_JOB,
  runningThenFinished,
  serving,
  SKIPPED_JOB,
  WAITING_JOB,
} from "./story-fixtures"
import { SyncResultsPage } from "./sync-results-page"

type Canvas = StoryContext["canvas"]

/** The heading at `level` whose text starts with `start`, once the page shows it. */
async function headingStarting(scope: Canvas, level: 2 | 3, start: string) {
  const headings = await scope.findAllByRole("heading", { level })
  const found = headings.find((h) => h.textContent.startsWith(start))
  if (!found) throw new Error(`No heading starts with ${start}`)
  return found
}

/** The bar that opens and closes the instance `name`. */
const instanceBar = async (canvas: Canvas, name: string) =>
  within(await headingStarting(canvas, 2, name)).getByRole("button")

/** The card of the instance `name`, to find its rows and buttons. */
async function instanceCard(canvas: Canvas, name: string) {
  const heading = await headingStarting(canvas, 2, name)
  // The open card's own slot name gives way to the Collapsible's, so scope to its content
  const card = heading.closest<HTMLElement>('[data-slot="card-content"]')
  if (!card) throw new Error(`No card around ${name}`)
  return within(card)
}

/** The bar that opens and closes the resource type `title` inside `card`. */
const rowBar = async (card: Canvas, title: string) =>
  within(await headingStarting(card, 3, title)).getByRole("button")

/** Expects the instance cards in the order of `names`. */
async function expectOrder(canvas: Canvas, names: string[]) {
  const headings = await canvas.findAllByRole("heading", { level: 2 })
  await expect(
    headings.map((h) => names.find((n) => h.textContent.startsWith(n)))
  ).toEqual(names)
}

const expectOpen = (element: HTMLElement, open: boolean) =>
  expect(element).toHaveAttribute("aria-expanded", String(open))

/** Expects no sidebar item to be marked as the current page. */
const expectNoCurrentNav = (canvas: Canvas) =>
  expect(canvas.queryAllByRole("link", { current: "page" })).toHaveLength(0)

const ATTENTION_FIRST = [
  "radarr-old",
  "radarr-4k",
  "sonarr-anime",
  "radarr-kids",
  "sonarr-main",
]

const meta = preview.meta({
  component: SyncResultsPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      // Every story requests the same job, so each needs its own frame and mock API to show its
      // own response
      story: { inline: false, height: "720px" },
    },
  },
  args: { jobId: JOB_ID },
  beforeEach: serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
  decorators: [
    (Story) => (
      // No sidebar item is marked on this page
      <AppFrame nav={NAV} home={HOME} currentHref={`/syncs/${JOB_ID}`}>
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

/**
 * A finished scheduled sync of five instances. Instances that need a look come first, and every
 * instance starts closed. Each bar shows its badge and change count, never words that repeat the
 * badge. Opening one shows its resource types with errors already open.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expectOrder(canvas, ATTENTION_FIRST)
    for (const name of ATTENTION_FIRST) {
      await expectOpen(await instanceBar(canvas, name), false)
    }
    const failed = await headingStarting(canvas, 2, "radarr-old")
    await expect(failed).toHaveTextContent("Failed")
    await expect(failed).toHaveTextContent("No changes")
    const partial = await headingStarting(canvas, 2, "radarr-4k")
    await expect(partial).toHaveTextContent("Partial")
    await expect(partial).toHaveTextContent(/\d+ changes/)
    await expect(canvas.queryByText(/applied/)).toBeNull()
    await userEvent.click(await instanceBar(canvas, "radarr-4k"))
    const card = await instanceCard(canvas, "radarr-4k")
    await expectOpen(await rowBar(card, "Quality Profiles"), true)
    await expectOpen(await rowBar(card, "Custom Formats"), false)
    await expect(canvas.getByText("started by schedule")).toBeVisible()
    await expectNoCurrentNav(canvas)
  },
})

/** Placeholder cards while the sync loads. */
export const Loading = meta.story({
  beforeEach: loadingJob,
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Sync results" })
    ).toBeVisible()
    await expect(canvasElement.querySelector("[aria-busy]")).not.toBeNull()
  },
})

/** The sync cannot load: the reason and Try again, which loads it. */
export const LoadFailed = meta.story({
  beforeEach: jobUnreachableOnce,
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Cannot load this sync")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expectOrder(canvas, ATTENTION_FIRST)
  },
})

/**
 * A reverse proxy answers with its own 404 page: the page shows a failed load naming the proxy,
 * not that the sync is gone, since the server never answered.
 */
export const LoadAnsweredByProxy = meta.story({
  beforeEach: jobAnsweredByProxy,
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Cannot load this sync")).toBeVisible()
    await expect(
      canvas.getByText(/reverse proxy, answered instead of it \(HTTP 404\)/)
    ).toBeVisible()
    await expect(
      canvas.queryByText("This sync is no longer available")
    ).toBeNull()
  },
})

/** The server no longer has the sync, or the address names none. */
export const NotFound = meta.story({
  beforeEach: jobGone,
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("This sync is no longer available")
    ).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Go to Overview" })
    ).toHaveAttribute("href", "/overview")
  },
})

/** A scheduled sync that did not run, with a link to the sync that was running. */
export const Skipped = meta.story({
  beforeEach: serving(SKIPPED_JOB),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("This scheduled sync did not run")
    ).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "View that sync" })
    ).toHaveAttribute("href", `/syncs/${OTHER_JOB_ID}`)
  },
})

/** The sync finished, but its results cannot load; Try again loads them. */
export const ResultsUnreadable = meta.story({
  beforeEach: resultsFailOnce,
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Cannot load the sync results")
    ).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expectOrder(canvas, ATTENTION_FIRST)
  },
})

/** The sync waits behind another one. */
export const Waiting = meta.story({
  beforeEach: serving(WAITING_JOB),
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Waiting")).toHaveLength(3)
    await expect(canvas.getByText("Running")).toBeVisible()
  },
})

/** The sync runs: each instance shows whether it waits, syncs, or finished. */
export const Running = meta.story({
  beforeEach: serving(RUNNING_JOB),
  play: async ({ canvas }) => {
    await expect(
      await headingStarting(canvas, 2, "radarr-4k")
    ).toHaveTextContent("Syncing")
    await expect(
      await headingStarting(canvas, 2, "sonarr-main")
    ).toHaveTextContent("Waiting")
    await expect(
      await headingStarting(canvas, 2, "sonarr-anime")
    ).toHaveTextContent("Succeeded")
    await expect(
      canvas.queryByRole("button", { name: /Collapse all/ })
    ).toBeNull()
  },
})

/** The page follows a running sync, and its results replace the progress without a reload. */
export const RunningThenFinished = meta.story({
  beforeEach: runningThenFinished,
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Syncing")).toBeVisible()
    await waitFor(() => expect(canvas.queryByText("Syncing")).toBeNull(), {
      timeout: 5000,
    })
    await expectOrder(canvas, ATTENTION_FIRST)
  },
})

/** Opened from one instance: that instance comes first, closed like the rest. */
export const FocusedInstance = meta.story({
  args: { focus: "sonarr-main" },
  play: async ({ canvas }) => {
    await expectOrder(canvas, [
      "sonarr-main",
      "radarr-old",
      "radarr-4k",
      "sonarr-anime",
      "radarr-kids",
    ])
    await expectOpen(await instanceBar(canvas, "sonarr-main"), false)
  },
})

/**
 * A preview sync: the label beside the title marks it, with no banner repeating it, and changes
 * read as what it would do.
 */
export const Preview = meta.story({
  beforeEach: serving(
    finishedJob(PARTIAL_RESULTS, { preview: true }),
    PARTIAL_RESULTS
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Preview")).toBeVisible()
    await expect(canvas.queryByRole("alert")).toBeNull()
    await userEvent.click(await instanceBar(canvas, "radarr-4k"))
    const card = await instanceCard(canvas, "radarr-4k")
    await expect(card.getByLabelText("Would create 6")).toBeVisible()
    await expect(
      card.getByRole("heading", { level: 4, name: /Would update/ })
    ).toBeVisible()
  },
})

/** Expects the instance the sync stopped during as Failed and the one it never reached as Skipped. */
async function expectStoppedInstances(canvas: Canvas) {
  const failed = await headingStarting(canvas, 2, "radarr-4k")
  await expect(failed).toHaveTextContent("Failed")
  await expect(failed).not.toHaveTextContent("stopped")
  const skipped = await headingStarting(canvas, 2, "sonarr-main")
  await expect(skipped).toHaveTextContent("Skipped")
  await expect(skipped).not.toHaveTextContent("stopped")
}

/**
 * The server stopped during the sync: one alert says so, and nothing else on the page repeats
 * it. The instance it was syncing failed and the one it never reached is skipped, each shown by
 * its badge alone.
 */
export const Interrupted = meta.story({
  beforeEach: serving(INTERRUPTED_JOB, INTERRUPTED_RESULTS),
  play: async ({ canvas }) => {
    const alert = within(await canvas.findByRole("alert"))
    await expect(alert.getByText("The sync did not finish")).toBeVisible()
    await expect(
      alert.getByText("The server stopped during the sync.")
    ).toBeVisible()
    await expect(canvas.queryByText(/stopped early/)).toBeNull()
    await expectStoppedInstances(canvas)
  },
})

/** An unexpected error stopped the sync: the same alert gives its server log reference. */
export const Faulted = meta.story({
  beforeEach: serving(FAULTED_JOB, FAULTED_RESULTS),
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert")
    await expect(
      within(alert).getByText("The sync did not finish")
    ).toBeVisible()
    await expect(alert).toHaveTextContent(
      "Unexpected error. Server log reference: 7f3a9c2e."
    )
    await expectStoppedInstances(canvas)
  },
})

/**
 * Every instance succeeded with nothing to change. A closed bar still counts the problems inside
 * it.
 */
export const NothingChanged = meta.story({
  beforeEach: serving(
    finishedJob(NOTHING_CHANGED_RESULTS),
    NOTHING_CHANGED_RESULTS
  ),
  play: async ({ canvas }) => {
    for (const name of ["radarr-kids", "radarr-main", "sonarr-main"]) {
      await expectOpen(await instanceBar(canvas, name), false)
    }
    const noted = within(await instanceBar(canvas, "sonarr-main"))
    await expect(noted.getByLabelText("1 warning")).toBeVisible()
    await expect(noted.getByLabelText("1 note")).toBeVisible()
    await expect(
      within(await instanceBar(canvas, "radarr-kids")).queryByLabelText(
        /warning|note|error/
      )
    ).toBeNull()
    await expect(
      canvas.getByRole("button", { name: /^Collapse all instances/ })
    ).toBeDisabled()
    await userEvent.click(await instanceBar(canvas, "radarr-kids"))
    const card = await instanceCard(canvas, "radarr-kids")
    await expect(card.getAllByText("No changes")).toHaveLength(3)
  },
})

/**
 * Collapse all closes its level and everything below it, then is dimmed because nothing below
 * is open.
 */
export const CollapseAll = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(await instanceBar(canvas, "radarr-old"))
    await userEvent.click(await instanceBar(canvas, "radarr-4k"))
    const card = await instanceCard(canvas, "radarr-4k")
    const rows = card.getByRole("button", {
      name: "Collapse all radarr-4k resource types",
    })
    await userEvent.click(rows)
    await expectOpen(await rowBar(card, "Quality Profiles"), false)
    await expect(rows).toBeDisabled()
    await expectOpen(await instanceBar(canvas, "radarr-4k"), true)

    const page = canvas.getByRole("button", {
      name: "Collapse all instances and resource types",
    })
    await userEvent.click(page)
    for (const name of ATTENTION_FIRST) {
      await expectOpen(await instanceBar(canvas, name), false)
    }
    await expect(page).toBeDisabled()
  },
})

/** Hovering a count names it. */
export const ChipTooltips = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(await instanceBar(canvas, "radarr-4k"))
    const card = await instanceCard(canvas, "radarr-4k")
    await userEvent.hover(card.getByLabelText("2 warnings"))
    await expect(
      await within(document.body).findByRole("tooltip")
    ).toHaveTextContent("2 warnings")
  },
})
