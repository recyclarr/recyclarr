import { http, HttpResponse } from "msw"

import type {
  SyncJobSummaryResponse,
  SyncScheduleResponse,
} from "@/api/generated/recyclarr"
import { AppFrame } from "@/components/app-frame"
import { answering, never, SYNC_JOBS, SYNC_SCHEDULE } from "@/lib/story-api"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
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

/** A sync as the job list reports it; every instance shares the job's result. */
function job(
  createdAt: string,
  status: string,
  options: {
    result?: SyncJobSummaryResponse["result"]
    trigger?: "Scheduled" | "Manual"
    preview?: boolean
    instances?: string[]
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
    instanceResults: (options.instances ?? ALL).map((name) => ({
      name,
      result: options.result,
    })),
  }
}

// Oldest first, as the server lists them
const HISTORY: SyncJobSummaryResponse[] = [
  job(at(3, 18), "Succeeded", { result: "succeeded" }),
  job(at(1, 12), "Interrupted", { result: "partial" }),
  job(at(1, 17, 58), "Failed", {
    result: "failed",
    trigger: "Manual",
    preview: true,
    instances: ["radarr-kids", "sonarr-anime"],
  }),
  job(at(1, 18), "Skipped"),
  job(at(0, 6), "Succeeded", { result: "succeeded" }),
  job(at(0, 9, 41), "Succeeded", {
    result: "succeeded",
    trigger: "Manual",
    preview: true,
    instances: ["radarr-4k"],
  }),
  job(at(0, 12), "Partial", { result: "partial" }),
  job(at(0, 14, 2), "Running", {
    trigger: "Manual",
    instances: ["sonarr-main", "radarr-main"],
  }),
]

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

/**
 * Syncs over three days, newest first: running, partial, a preview that succeeded, succeeded,
 * skipped, one the server stopped after some instances finished (Partial), and a preview that
 * failed.
 */
export const Default = meta.story({})

/** A sync waits behind the one that runs. */
export const Waiting = meta.story({
  beforeEach: serving([
    ...HISTORY,
    job(at(0, 14, 5), "Pending", {
      trigger: "Manual",
      instances: ["radarr-4k"],
    }),
  ]),
})

/** The built-in schedule is off. */
export const ScheduleOff = meta.story({
  beforeEach: serving(HISTORY, {
    ...ON_SCHEDULE,
    enabled: false,
    nextOccurrence: null,
  }),
})

/** Placeholder shapes while the list loads. */
export const Loading = meta.story({
  beforeEach: answering(
    http.get(SYNC_JOBS, never),
    http.get(SYNC_SCHEDULE, never)
  ),
})

/** No syncs yet: a sentence says what shows here and leads to Overview. */
export const Empty = meta.story({
  beforeEach: serving([]),
})

/** The list cannot load: the count is left out and an alert with Try again replaces the rows. */
export const LoadFailed = meta.story({
  beforeEach: answering(http.get(SYNC_JOBS, () => HttpResponse.error())),
})

/** Only the schedule cannot load: an alert says so, the next sync is left out, and the rows show. */
export const ScheduleFailed = meta.story({
  beforeEach: answering(http.get(SYNC_SCHEDULE, () => HttpResponse.error())),
})
