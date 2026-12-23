import { http, HttpResponse } from "msw"
import { expect, waitFor, within } from "storybook/test"

import type {
  OutcomeCountsResponse,
  SyncJobSummaryResponse,
  SyncScheduleResponse,
} from "@/api/generated/recyclarr"
import { AppFrame } from "@/components/app-frame"
import { answering, never, SYNC_JOBS, SYNC_SCHEDULE } from "@/lib/story-api"
import { pageHeader, type PlayContext } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"
import { timeOfDay } from "@/lib/sync-schedule"
import { HOME, NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
import { dayHeading } from "./sync-history-model"
import { SyncHistoryPage } from "./sync-history-page"

/** A time `daysAgo` days before today, at `hour`:`minute` in the browser's time zone. */
function at(daysAgo: number, hour: number, minute = 0) {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

const ALL = [
  "sonarr-main",
  "sonarr-anime",
  "radarr-main",
  "radarr-4k",
  "radarr-kids",
]

let nextId = 0

const NONE: OutcomeCountsResponse = { error: 0, warning: 0, info: 0 }

/**
 * A sync as the job list reports it; every instance shares the job's result. Each instance with
 * a result counts its outcomes, `outcomes` for the first and none for the rest.
 */
function job(
  createdAt: string,
  status: string,
  options: {
    result?: SyncJobSummaryResponse["result"]
    trigger?: "Scheduled" | "Manual"
    preview?: boolean
    instances?: string[]
    outcomes?: OutcomeCountsResponse
  } = {}
): SyncJobSummaryResponse {
  nextId += 1
  return {
    id: `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`,
    status,
    trigger: options.trigger ?? "Scheduled",
    createdAt,
    result: options.result,
    preview: options.preview ?? false,
    instanceResults: (options.instances ?? ALL).map((name, i) => ({
      name,
      result: options.result,
      outcomeCounts: options.result
        ? i === 0
          ? (options.outcomes ?? NONE)
          : NONE
        : undefined,
    })),
  }
}

// Every sample sync before the running one, oldest first
const EARLIER: SyncJobSummaryResponse[] = [
  job(at(3, 18), "Succeeded", {
    result: "succeeded",
    outcomes: { error: 0, warning: 2, info: 1 },
  }),
  job(at(1, 12), "Interrupted", { result: "partial" }),
  job(at(1, 17, 58), "Failed", {
    result: "failed",
    trigger: "Manual",
    preview: true,
    instances: ["radarr-kids", "sonarr-anime"],
  }),
  job(at(1, 18), "Skipped"),
  job(at(0, 6), "Succeeded", {
    result: "succeeded",
    outcomes: { error: 0, warning: 0, info: 3 },
  }),
  job(at(0, 9, 41), "Succeeded", {
    result: "succeeded",
    trigger: "Manual",
    preview: true,
    instances: ["radarr-4k"],
  }),
  job(at(0, 12), "Partial", {
    result: "partial",
    outcomes: { error: 1, warning: 1, info: 0 },
  }),
]

const RUNNING_JOB = job(at(0, 14, 2), "Running", {
  trigger: "Manual",
  instances: ["sonarr-main", "radarr-main"],
})

// sonarr-main finished with a warning while radarr-main still syncs
const RUNNING: SyncJobSummaryResponse = {
  ...RUNNING_JOB,
  instanceResults: [
    {
      name: "sonarr-main",
      result: "succeeded",
      outcomeCounts: { error: 0, warning: 1, info: 0 },
    },
    { name: "radarr-main" },
  ],
}

// Oldest first, as the server lists them
const HISTORY = [...EARLIER, RUNNING]

const ON_SCHEDULE: SyncScheduleResponse = {
  enabled: true,
  cron: "0 */6 * * *",
  timeZone: "UTC",
  previousOccurrence: at(0, 12),
  nextOccurrence: at(0, 18),
}

/** A `beforeEach` that answers the page's two requests. */
const serving = (
  jobs: SyncJobSummaryResponse[],
  schedule: SyncScheduleResponse = ON_SCHEDULE
) =>
  answering(
    http.get(SYNC_JOBS, () => HttpResponse.json({ jobs })),
    http.get(SYNC_SCHEDULE, () => HttpResponse.json(schedule))
  )

const meta = preview.meta({
  component: SyncHistoryPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      // Stories answer the same requests differently, so each needs its own frame and mock API
      story: { inline: false, height: "720px" },
    },
  },
  beforeEach: serving(HISTORY),
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} home={HOME} currentHref="/syncs">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

const page = (context: PlayContext) => within(context.canvasElement)

/** The rows under the day heading `day`, once the list has loaded. */
async function rowsOf(context: PlayContext, day: string) {
  const list = await page(context).findByRole("list", { name: day })
  return within(list).getAllByRole("listitem")
}

/**
 * Syncs over three days, newest first: running, partial, a preview that succeeded, succeeded,
 * skipped, one the server stopped after some instances finished (Partial), and a preview that
 * failed. Each row opens its sync's results; a finished sync that reported warnings or notes
 * shows their icon after its badge.
 */
export const Default = meta.story({
  play: async (context) => {
    const today = await rowsOf(context, "Today")
    await expect(
      page(context)
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent)
    ).toEqual(["Today", "Yesterday", dayHeading(new Date(at(3, 18)))])
    await expect(pageHeader(context)).toHaveTextContent("8 syncs")
    await waitFor(() =>
      expect(pageHeader(context)).toHaveTextContent("next sync")
    )

    const badges = (rows: HTMLElement[], words: RegExp) =>
      rows.map((row) => row.textContent.match(words)?.[0])
    const results = /Syncing|Waiting|Succeeded|Partial|Failed|Skipped/
    await expect(badges(today, results)).toEqual([
      "Syncing",
      "Partial",
      "Succeeded",
      "Succeeded",
    ])
    const yesterday = await rowsOf(context, "Yesterday")
    await expect(badges(yesterday, results)).toEqual([
      "Skipped",
      "Failed",
      "Partial",
    ])

    // Warning or note icons, named by their counts: none on a running sync, even when an instance
    // that finished reported a warning, nor on a skipped sync or one without warnings or notes
    const icons = (rows: HTMLElement[]) =>
      rows.map((row) => within(row).queryByRole("img")?.ariaLabel)
    await expect(icons(today)).toEqual([
      undefined,
      "1 warning",
      undefined,
      "3 notes",
    ])
    await expect(icons(yesterday)).toEqual([undefined, undefined, undefined])
    const oldest = await rowsOf(context, dayHeading(new Date(at(3, 18))))
    await expect(icons(oldest)).toEqual(["2 warnings, 1 note"])

    const running = within(today[0])
    await expect(running.getByText(timeOfDay(RUNNING.createdAt))).toBeVisible()
    await expect(running.getByText("Manual · 2 instances")).toBeVisible()
    await expect(running.queryByText("Preview")).toBeNull()
    await expect(running.getByRole("link")).toHaveAttribute(
      "href",
      `/syncs/${RUNNING.id}`
    )
    await expect(within(today[2]).getByText("Preview")).toBeVisible()
    await expect(
      within(today[2]).getByText("Manual · 1 instance")
    ).toBeVisible()
    await expect(
      within(yesterday[0]).getByText("Scheduled · 5 instances")
    ).toBeVisible()
  },
})

/** A sync waits behind the one that runs. */
export const Waiting = meta.story({
  tags: ["behavior"],
  beforeEach: serving([
    ...HISTORY,
    job(at(0, 14, 5), "Pending", {
      trigger: "Manual",
      instances: ["radarr-4k"],
    }),
  ]),
  play: async (context) => {
    const today = await rowsOf(context, "Today")
    await expect(within(today[0]).getByText("Waiting")).toBeVisible()
    await expect(within(today[1]).getByText("Syncing")).toBeVisible()
  },
})

/** The built-in schedule is off. */
export const ScheduleOff = meta.story({
  tags: ["behavior"],
  beforeEach: serving(HISTORY, {
    ...ON_SCHEDULE,
    enabled: false,
    nextOccurrence: null,
  }),
  play: async (context) => {
    await expect(
      await within(pageHeader(context)).findByText("sync schedule off")
    ).toBeVisible()
    await expect(pageHeader(context)).not.toHaveTextContent("next sync")
  },
})

/** Placeholder shapes while the list loads. */
export const Loading = meta.story({
  beforeEach: answering(
    http.get(SYNC_JOBS, never),
    http.get(SYNC_SCHEDULE, never)
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy=true]")).not.toBeNull()
  },
})

/** No syncs yet: a sentence says what shows here and leads to Overview. */
export const Empty = meta.story({
  beforeEach: serving([]),
  play: async (context) => {
    await expect(await page(context).findByText("No syncs yet")).toBeVisible()
    await expect(
      page(context).getByRole("link", { name: "Go to Overview" })
    ).toHaveAttribute("href", "/overview")
    await expect(pageHeader(context)).toHaveTextContent("0 syncs")
  },
})

/** The list cannot load: the count is left out and an alert with Try again replaces the rows. */
export const LoadFailed = meta.story({
  beforeEach: answering(http.get(SYNC_JOBS, () => HttpResponse.error())),
  play: async (context) => {
    await expect(await page(context).findByRole("alert")).toHaveTextContent(
      "Cannot load sync history"
    )
    await expect(
      page(context).getByRole("button", { name: "Try again" })
    ).toBeEnabled()
    await expect(pageHeader(context)).not.toHaveTextContent(/\d+ syncs?/)
    await expect(
      page(context).queryByRole("list", { name: "Today" })
    ).toBeNull()
  },
})

/** Only the schedule cannot load: an alert says so, the next sync is left out, and the rows show. */
export const ScheduleFailed = meta.story({
  beforeEach: answering(http.get(SYNC_SCHEDULE, () => HttpResponse.error())),
  play: async (context) => {
    await expect(await page(context).findByRole("alert")).toHaveTextContent(
      "Cannot load the schedule"
    )
    await expect(await rowsOf(context, "Today")).toHaveLength(4)
    await expect(pageHeader(context)).not.toHaveTextContent("next sync")
  },
})

const STARTED_LATER = job(at(0, 14, 9), "Pending", { trigger: "Manual" })

/**
 * The running sync finishes and another starts while the page is open: the list reloads every
 * second while a sync runs, so the row turns Partial and the new sync appears without a reload.
 */
export const SyncFinishes = meta.story({
  tags: ["behavior"],
  beforeEach: answering(
    http.get(SYNC_JOBS, () => HttpResponse.json({ jobs: HISTORY }), {
      once: true,
    }),
    http.get(SYNC_JOBS, () =>
      HttpResponse.json({
        jobs: [
          ...EARLIER,
          {
            ...RUNNING,
            status: "Partial",
            result: "partial",
            instanceResults: [
              { name: "sonarr-main", result: "succeeded" },
              { name: "radarr-main", result: "partial" },
            ],
          },
          STARTED_LATER,
        ],
      })
    )
  ),
  play: async (context) => {
    const first = await rowsOf(context, "Today")
    await expect(within(first[0]).getByText("Syncing")).toBeVisible()
    await waitFor(
      async () => {
        const today = await rowsOf(context, "Today")
        await expect(today).toHaveLength(5)
        await expect(within(today[0]).getByText("Waiting")).toBeVisible()
        await expect(within(today[1]).getByText("Partial")).toBeVisible()
      },
      { timeout: 3000 }
    )
  },
})
