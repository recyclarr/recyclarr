import { useState } from "react"
import type { StoryContext } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor, within } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import {
  ADOPTED_RESULTS,
  FAULTED_JOB,
  FAULTED_RESULTS,
  finishedJob,
  INTERRUPTED_JOB,
  INTERRUPTED_RESULTS,
  JOB_ID,
  NOTHING_CHANGED_RESULTS,
  OTHER_JOB_ID,
  PARTIAL_RESULTS,
  RUNNING_JOB,
  serving,
  SKIPPED_JOB,
  WAITING_JOB,
} from "@/lib/sample-syncs"
import {
  pageHeader,
  pickInSplit,
  SELECT_OPEN,
  shown,
} from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
import {
  jobAnsweredByProxy,
  jobGone,
  jobUnreachableOnce,
  loadingJob,
  resultsFailOnce,
  runningThenFinished,
} from "./story-fixtures"
import { SyncResultsPage } from "./sync-results-page"

type Canvas = StoryContext["canvas"]

/** The list of instances, once the page shows it. */
const instanceList = async (canvas: Canvas) =>
  within(await canvas.findByRole("navigation", { name: "Instances" }))

/** The list's button for the instance `name`. */
const instanceButton = async (canvas: Canvas, name: string) =>
  (await instanceList(canvas)).getByRole("button", {
    name: new RegExp(`^${name}\\b`),
  })

/** The detail of the shown instance `name`, to find its rows, counts, and links. */
async function detail(canvas: Canvas, name: string) {
  const heading = await canvas.findByRole("heading", { level: 2, name })
  const section = heading.closest("section")
  if (!section) throw new Error(`No detail around ${name}`)
  return within(section)
}

/** Picks the instance `name` and returns its detail. */
async function pick(canvas: Canvas, name: string) {
  await pickInSplit("Instances", new RegExp(`^${name}\\b`))
  return detail(canvas, name)
}

/** The bar that opens and closes the resource type `title` inside `scope`. */
async function rowBar(scope: Canvas, title: string) {
  const headings = await scope.findAllByRole("heading", { level: 3 })
  const found = headings.find((h) => h.textContent.startsWith(title))
  if (!found) throw new Error(`No resource type ${title}`)
  return within(found).getByRole("button")
}

/** Expects the list's instances in the order of `names`. */
async function expectOrder(canvas: Canvas, names: string[]) {
  const buttons = (await instanceList(canvas)).getAllByRole("button")
  await expect(
    buttons.map((b) => names.find((n) => b.textContent.startsWith(n)))
  ).toEqual(names)
}

/** The accessible name of the warning or note icon in `scope`, which names its counts. */
const iconName = (scope: HTMLElement) =>
  within(scope).queryByRole("img")?.ariaLabel ?? undefined

/**
 * Expects the warning or note icon of the page header to be named `header`, and the icon of each
 * listed instance to be named as in `instances`, in list order (`undefined` for no icon).
 */
async function expectIcons(
  { canvas, canvasElement }: { canvas: Canvas; canvasElement: HTMLElement },
  header: string | undefined,
  instances: Record<string, string | undefined>
) {
  await expectOrder(canvas, Object.keys(instances))
  for (const [name, icon] of Object.entries(instances)) {
    await expect(iconName(await instanceButton(canvas, name))).toBe(icon)
  }
  await expect(iconName(pageHeader({ canvasElement }))).toBe(header)
}

const expectOpen = (element: HTMLElement, open: boolean) =>
  expect(element).toHaveAttribute("aria-expanded", String(open))

/** Expects the sidebar to mark Sync history, the page that owns sync results. */
const expectSyncHistoryMarked = (canvas: Canvas) =>
  expect(canvas.getByRole("link", { name: "Sync history" })).toHaveAttribute(
    "aria-current",
    "true"
  )

const ATTENTION_FIRST = [
  "radarr-old",
  "radarr-4k",
  "sonarr-anime",
  "radarr-kids",
  "sonarr-main",
]

/**
 * The page with its picked instance held in state, as the route holds it in `?instance=`.
 * `instance` is the address the story opens with.
 */
function PageWithAddress(props: { jobId: string; instance?: string }) {
  const [instance, setInstance] = useState(props.instance)
  return (
    <SyncResultsPage
      jobId={props.jobId}
      instance={instance}
      onInstanceChange={setInstance}
    />
  )
}

const meta = preview.meta({
  component: PageWithAddress,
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
      <AppFrame nav={NAV} home={HOME} currentHref={`/syncs/${JOB_ID}`}>
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

/**
 * A finished scheduled sync of five instances, as a list and detail split. Instances that need a
 * look come first; each list row shows only the name and result. The picked one shows its service,
 * change count, and problem counts under its name, never words that repeat the badge, and every
 * resource type open. The header's result and each instance that reported warnings or notes
 * show their icon.
 */
export const Default = meta.story({
  args: { instance: "radarr-4k" },
  play: async ({ canvas, canvasElement }) => {
    await expectIcons({ canvas, canvasElement }, "6 warnings, 2 notes", {
      "radarr-old": undefined,
      "radarr-4k": "3 warnings, 2 notes",
      "sonarr-anime": "3 warnings",
      "radarr-kids": undefined,
      "sonarr-main": undefined,
    })
    await expect(await instanceButton(canvas, "radarr-old")).toHaveTextContent(
      "Failed"
    )
    const radarr4k = await detail(canvas, "radarr-4k")
    await expect(radarr4k.getByText(/Radarr · \d+ changes/)).toBeVisible()
    // The count under the name; the error's own box repeats the words as its title
    await expect(radarr4k.getAllByText("1 error").at(0)).toBeVisible()
    await expect(canvas.queryByText(/applied/)).toBeNull()
    await expectOpen(await rowBar(radarr4k, "Quality Profiles"), true)
    await expectOpen(await rowBar(radarr4k, "Custom Formats"), true)
    await expect(
      radarr4k.getByRole("link", { name: "Go to instance" })
    ).toHaveAttribute("href", "/instances?instance=radarr-4k")
    await expect(canvas.getByText("started by schedule")).toBeVisible()
    await expectSyncHistoryMarked(canvas)
  },
})

/** Placeholder rows while the sync loads. */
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
  tags: ["behavior"],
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
      canvas.getByRole("link", { name: "Go to Sync history" })
    ).toHaveAttribute("href", "/syncs")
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
  tags: ["behavior"],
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
  tags: ["behavior"],
  beforeEach: serving(WAITING_JOB),
  play: async ({ canvas }) => {
    const list = await instanceList(canvas)
    await expect(list.getAllByText("Waiting")).toHaveLength(3)
    await expect(canvas.getByText("Running")).toBeVisible()
  },
})

/**
 * The sync runs: each instance shows whether it waits, syncs, or finished, with no warning or note
 * icons until the whole sync has results. A picked instance says its results show when the whole
 * sync finishes.
 */
export const Running = meta.story({
  args: { instance: "radarr-4k" },
  beforeEach: serving(RUNNING_JOB),
  play: async ({ canvas, canvasElement }) => {
    await expectIcons({ canvas, canvasElement }, undefined, {
      "radarr-4k": undefined,
      "sonarr-anime": undefined,
      "sonarr-main": undefined,
    })
    await expect(await instanceButton(canvas, "radarr-4k")).toHaveTextContent(
      "Syncing"
    )
    await expect(await instanceButton(canvas, "sonarr-main")).toHaveTextContent(
      "Waiting"
    )
    await expect(
      await instanceButton(canvas, "sonarr-anime")
    ).toHaveTextContent("Succeeded")
    const radarr4k = await detail(canvas, "radarr-4k")
    await expect(
      radarr4k.getByText(
        "Results show when every instance has finished syncing."
      )
    ).toBeVisible()
    await expect(
      canvas.queryByRole("button", { name: /Collapse all/ })
    ).toBeNull()
  },
})

/** The page follows a running sync, and its results replace the progress without a reload. */
export const RunningThenFinished = meta.story({
  tags: ["behavior"],
  beforeEach: runningThenFinished,
  play: async ({ canvas }) => {
    await expect(
      await (await instanceList(canvas)).findByText("Syncing")
    ).toBeVisible()
    await waitFor(
      () => expect(canvas.queryAllByText("Syncing")).toHaveLength(0),
      {
        timeout: 5000,
      }
    )
    await expectOrder(canvas, ATTENTION_FIRST)
  },
})

/**
 * Picking an instance shows its detail. A resource type skipped because another failed says so on
 * its line.
 */
export const PickedInstance = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    const anime = await pick(canvas, "sonarr-anime")
    await expect(
      anime.getByText("Skipped because Custom Formats did not sync.")
    ).toBeVisible()
    // The line is not an outcome the server reported, so no note box or count holds it
    await expect(anime.queryByText(/note/)).toBeNull()
  },
})

/**
 * A preview sync: the label beside the title marks it, with no banner repeating it, and changes
 * read as what it would do.
 */
export const Preview = meta.story({
  args: { instance: "radarr-4k" },
  beforeEach: serving(
    finishedJob(PARTIAL_RESULTS, { preview: true }),
    PARTIAL_RESULTS
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Preview")).toBeVisible()
    await expect(canvas.queryByRole("alert")).toBeNull()
    const radarr4k = await detail(canvas, "radarr-4k")
    await expect(radarr4k.getByText("Would create 6")).toBeVisible()
    await expect(
      radarr4k.getAllByRole("heading", { level: 4, name: /Would update/ })
    ).not.toHaveLength(0)
  },
})

/**
 * The server stopped during the sync: one alert says so for the whole sync. The instance it was
 * syncing failed and says why; the one it never reached is skipped.
 */
export const Interrupted = meta.story({
  args: { instance: "radarr-4k" },
  beforeEach: serving(INTERRUPTED_JOB, INTERRUPTED_RESULTS),
  play: async ({ canvas }) => {
    const alert = within(await canvas.findByRole("alert"))
    await expect(alert.getByText("The sync did not finish")).toBeVisible()
    await expect(
      alert.getByText("The server stopped during the sync.")
    ).toBeVisible()
    await expect(await instanceButton(canvas, "radarr-4k")).toHaveTextContent(
      "Failed"
    )
    await expect(await instanceButton(canvas, "sonarr-main")).toHaveTextContent(
      "Skipped"
    )
    const during = await detail(canvas, "radarr-4k")
    await expect(
      during.getByText("The sync stopped during this instance.")
    ).toBeVisible()
  },
})

/**
 * An unexpected error stopped the sync: the alert gives its server log reference, and an instance
 * the sync never reached says so.
 */
export const Faulted = meta.story({
  tags: ["behavior"],
  beforeEach: serving(FAULTED_JOB, FAULTED_RESULTS),
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert")
    await expect(
      within(alert).getByText("The sync did not finish")
    ).toBeVisible()
    await expect(alert).toHaveTextContent(
      "Unexpected error. Server log reference: 7f3a9c2e."
    )
    const before = await pick(canvas, "sonarr-main")
    await expect(
      before.getByText("The sync stopped before this instance.")
    ).toBeVisible()
  },
})

/**
 * Every instance succeeded with nothing to change. The instance with a warning and a note shows
 * their icon, as does the header's result. Resource types with nothing to list read "No changes"
 * and do not open.
 */
export const NothingChanged = meta.story({
  args: { instance: "radarr-kids" },
  beforeEach: serving(
    finishedJob(NOTHING_CHANGED_RESULTS),
    NOTHING_CHANGED_RESULTS
  ),
  play: async ({ canvas, canvasElement }) => {
    await expectIcons({ canvas, canvasElement }, "1 warning, 1 note", {
      "radarr-kids": undefined,
      "radarr-main": undefined,
      "sonarr-main": "1 warning, 1 note",
    })
    const radarrKids = await detail(canvas, "radarr-kids")
    await expect(radarrKids.queryByText(/warning|note|error/)).toBeNull()
    await expect(radarrKids.getAllByText("No changes")).toHaveLength(3)
    await expect(
      radarrKids.queryByRole("button", { name: /Collapse all/ })
    ).toBeNull()
  },
})

/**
 * A first sync that took over what the instance already had. The 65 custom formats read as one
 * line with a Show list button, yet count as 65 notes, as every level counts them; the lone
 * quality profile keeps its own note.
 */
export const ManyAdopted = meta.story({
  beforeEach: serving(finishedJob(ADOPTED_RESULTS), ADOPTED_RESULTS),
  play: async ({ canvas, canvasElement }) => {
    await expectIcons({ canvas, canvasElement }, "66 notes", {
      radarr: "66 notes",
    })
    const radarr = await detail(canvas, "radarr")
    await expect(
      radarr.getByRole("heading", { level: 4, name: "65 notes" })
    ).toBeVisible()
    await expect(
      radarr.getByText(
        "Recyclarr now manages 65 custom formats that already existed in Radarr."
      )
    ).toBeVisible()
    await expect(
      radarr.getAllByRole("button", { name: "Show list" })
    ).toHaveLength(1)
    await expect(
      radarr.getByText(/Quality profile 'UHD Bluray \+ WEB'/)
    ).toBeVisible()
  },
})

/** Show list opens a side panel that lists every grouped note by name. */
export const ListOpen = meta.story({
  beforeEach: serving(finishedJob(ADOPTED_RESULTS), ADOPTED_RESULTS),
  play: async ({ canvas }) => {
    const radarr = await detail(canvas, "radarr")
    await userEvent.click(radarr.getByRole("button", { name: "Show list" }))
    const panel = await screen.findByRole("dialog", {
      name: "Custom formats Recyclarr now manages",
    })
    const rows = within(panel).getAllByRole("row")
    await expect(rows).toHaveLength(66)
    await expect(
      within(rows[1] as HTMLElement).getAllByRole("cell")[0]
    ).toHaveTextContent("4OD")
  },
})

/** Collapse all closes every resource type of the instance, then is dimmed. */
export const CollapseAll = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    const radarr4k = await pick(canvas, "radarr-4k")
    const collapse = radarr4k.getByRole("button", {
      name: "Collapse all radarr-4k resource types",
    })
    await userEvent.click(collapse)
    await expectOpen(await rowBar(radarr4k, "Quality Profiles"), false)
    await expectOpen(await rowBar(radarr4k, "Custom Formats"), false)
    await expect(collapse).toBeDisabled()
  },
})

const LONG_NAME =
  "radarr-4k-hdr-remux-living-room-media-server-primary-library-001"

const LONG_NAME_RESULTS = {
  ...PARTIAL_RESULTS,
  instances: PARTIAL_RESULTS.instances.map((i) =>
    i.name === "radarr-4k" ? { ...i, name: LONG_NAME } : i
  ),
}

/**
 * A 64-character instance name: its list row ends in an ellipsis and keeps the height of every
 * other row; the detail heading shows the full name.
 */
export const LongName = meta.story({
  tags: ["behavior"],
  beforeEach: serving(finishedJob(LONG_NAME_RESULTS), LONG_NAME_RESULTS),
  play: async ({ canvas }) => {
    const list = await instanceList(canvas)
    const heights = list
      .getAllByRole("button")
      .map((b) => b.getBoundingClientRect().height)
    await expect(new Set(heights).size).toBe(1)
    await pick(canvas, LONG_NAME)
  },
})

const PHONE = { viewport: { value: "mobile1", isRotated: false } }

/** On a phone, a dropdown takes the place of the list. Closed, it shows the instance's result. */
export const Phone = meta.story({
  args: { instance: "sonarr-anime" },
  globals: PHONE,
  play: async ({ canvas }) => {
    const anime = await detail(canvas, "sonarr-anime")
    await expect(anime.getByText(/^Sonarr/)).toBeVisible()
    const instances = canvas.getByRole("combobox", { name: "Instances" })
    await expect(instances).toHaveTextContent(/^sonarr-anime/)
    await expect(iconName(instances)).toBe("3 warnings")
  },
})

/** Open, the dropdown shows every instance with the same marks as the list. */
export const PhoneInstances = meta.story({
  globals: PHONE,
  parameters: SELECT_OPEN,
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("combobox", { name: "Instances" })
    )
    await shown(
      screen.findByRole("option", {
        name: /^radarr-4k .*3 warnings, 2 notes$/,
      })
    )
    await expect(
      screen
        .getAllByRole("option")
        .map((o) => ATTENTION_FIRST.find((n) => o.textContent.startsWith(n)))
    ).toEqual(ATTENTION_FIRST)
  },
})
