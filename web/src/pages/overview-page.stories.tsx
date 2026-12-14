import { http, HttpResponse } from "msw"
import { expect, userEvent, waitFor, within } from "storybook/test"

import type {
  DiagnosticResponse,
  InstanceResponse,
  SyncScheduleResponse,
} from "@/api/generated/recyclarr"
import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../.storybook/preview"
import { OverviewPage } from "./overview-page"
import {
  answering,
  INSTANCES,
  LAST_JOB_ID,
  never,
  partial,
  RADARR_4K,
  RADARR_MAIN,
  SONARR_ANIME_INVALID,
  SONARR_MAIN,
  SONARR_MAIN_REJECTED,
  type PlayContext,
} from "./instances/story-fixtures"

const SCHEDULE = "/api/v1/sync/schedule"
const DIAGNOSTICS = "/api/v1/diagnostics"

const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000).toISOString()

const ON_SCHEDULE: SyncScheduleResponse = {
  enabled: true,
  cron: "0 */6 * * *",
  timeZone: "UTC",
  previousOccurrence: hoursFromNow(-3),
  nextOccurrence: hoursFromNow(3),
}

const RADARR_MAIN_PARTIAL: InstanceResponse = {
  ...RADARR_MAIN,
  lastSync: partial("5.14.0"),
}

const RADARR_NEW: InstanceResponse = {
  name: "radarr-new",
  service: "radarr",
  source: "api",
  baseUrl: "http://radarr-new:7878",
  enabled: true,
  status: "valid",
  errors: [],
}

const MIXED = [SONARR_MAIN, RADARR_MAIN_PARTIAL, RADARR_4K, RADARR_NEW]

const SYNC_JOB_ID = "0b6f3c1e-2a4d-4e8b-9c7f-5d1a2b3c4d5e"

/** A `beforeEach` that answers the page's three requests. */
const serving = (
  instances: InstanceResponse[],
  schedule: SyncScheduleResponse = ON_SCHEDULE,
  diagnostics: DiagnosticResponse[] = []
) =>
  answering(
    http.get(INSTANCES, () => HttpResponse.json({ instances })),
    http.get(SCHEDULE, () => HttpResponse.json(schedule)),
    http.get(DIAGNOSTICS, () => HttpResponse.json({ diagnostics }))
  )

const meta = preview.meta({
  component: OverviewPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      // Stories answer the same requests differently, so each needs its own frame and mock API
      story: { inline: false, height: "720px" },
    },
  },
  beforeEach: serving(MIXED),
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} home={HOME} currentHref="/overview">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

const page = (context: PlayContext) => within(context.canvasElement)

/** The page header, which holds the title and the line of facts under it. */
function header(context: PlayContext) {
  const title = page(context).getByRole("heading", { level: 1 })
  const element = title.closest("header")
  if (!element) throw new Error("No page header")
  return element
}

/** The rows of the section titled `name`, such as "2 need attention", once loaded. */
async function section(context: PlayContext, name: string) {
  const list = await page(context).findByRole("list", { name })
  return within(list).getAllByRole("listitem")
}

/** Every instance row, in page order, once the instances have loaded. */
async function allRows(context: PlayContext) {
  await page(context).findAllByRole("heading", { level: 2 })
  return page(context)
    .getAllByRole("list")
    .filter((list) => list.closest("section"))
    .flatMap((list) => within(list).getAllByRole("listitem"))
}

/**
 * Instances that need attention in their own section above the rest; the instance count and the
 * next scheduled sync under the title. A row with a last sync links to its results.
 */
export const Default = meta.story({
  play: async (context) => {
    await expect(await section(context, "2 need attention")).toHaveLength(2)
    await expect(header(context)).toHaveTextContent("4 instances")
    await waitFor(() => expect(header(context)).toHaveTextContent("next sync"))
    await expect(header(context)).not.toHaveTextContent(
      "Nothing needs attention"
    )
    const everythingElse = await section(context, "Everything else")
    await expect(everythingElse.map((r) => r.textContent)).toEqual([
      expect.stringContaining("sonarr-main"),
      expect.stringContaining("radarr-new"),
    ])
    const rows = await allRows(context)
    await expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("radarr-4k"),
      expect.stringContaining("radarr-main"),
      expect.stringContaining("sonarr-main"),
      expect.stringContaining("radarr-new"),
    ])
    await expect(within(rows[0]).getByText("Error")).toBeVisible()
    await expect(within(rows[1]).getByText("Partial")).toBeVisible()
    await expect(within(rows[2]).getByText("Healthy")).toBeVisible()
    await expect(within(rows[3]).getByText("Never synced")).toBeVisible()
    await expect(within(rows[3]).getByText("Radarr")).toBeVisible()
    // Rows with a last sync open its results with that instance first
    for (const [index, name] of [
      "radarr-4k",
      "radarr-main",
      "sonarr-main",
    ].entries()) {
      await expect(within(rows[index]).getByRole("link")).toHaveAttribute(
        "href",
        `/syncs/${LAST_JOB_ID}?instance=${name}`
      )
    }
    await expect(within(rows[3]).queryByRole("link")).toBeNull()
    await expect(
      page(context).getByRole("link", { name: "Manage instances" })
    ).toHaveAttribute("href", "/instances")
  },
})

/**
 * Nothing needs attention, and the server has no problems: one section lists every instance, and
 * the facts say nothing needs attention.
 */
export const AllHealthy = meta.story({
  beforeEach: serving([SONARR_MAIN, RADARR_MAIN]),
  play: async (context) => {
    await expect(await section(context, "Instances")).toHaveLength(2)
    await expect(header(context)).toHaveTextContent("Nothing needs attention")
    await expect(
      page(context).queryByRole("heading", { name: "Everything else" })
    ).toBeNull()
    await expect(page(context).queryByRole("alert")).toBeNull()
  },
})

/** Placeholder shapes while the instance list loads. */
export const Loading = meta.story({
  beforeEach: answering(http.get(INSTANCES, never)),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy=true]")).not.toBeNull()
  },
})

/**
 * The instance list cannot load: the instance count is left out, an alert replaces the rows, and
 * Try again loads it.
 */
export const LoadFailed = meta.story({
  beforeEach: answering(
    http.get(INSTANCES, () => HttpResponse.error(), { once: true })
  ),
  play: async (context) => {
    await expect(
      await page(context).findByText("Cannot load instances")
    ).toBeVisible()
    await waitFor(() => expect(header(context)).toHaveTextContent("next sync"))
    await expect(header(context)).not.toHaveTextContent("instances")
    await userEvent.click(
      page(context).getByRole("button", { name: "Try again" })
    )
    await allRows(context)
  },
})

/** No instances yet: the count reads 0, with a sentence and a way to the page that adds them. */
export const Empty = meta.story({
  beforeEach: serving([]),
  play: async (context) => {
    await expect(
      await page(context).findByText("No instances yet")
    ).toBeVisible()
    await expect(
      page(context).getByRole("link", { name: "Go to Instances" })
    ).toHaveAttribute("href", "/instances")
    await expect(header(context)).toHaveTextContent("0 instances")
    await expect(header(context)).not.toHaveTextContent(
      "Nothing needs attention"
    )
  },
})

const diagnostic = (
  code: string,
  severity: DiagnosticResponse["severity"],
  message: string
): DiagnosticResponse => ({ id: code, code, severity, message })

/** The server's problems: errors in a red alert, warnings in a neutral one, above everything. */
export const ServerProblems = meta.story({
  beforeEach: serving(MIXED, ON_SCHEDULE, [
    diagnostic(
      "guideUpdateRejected",
      "error",
      "A guide update would break the configuration, so syncs keep using the guide data from before the update."
    ),
    diagnostic(
      "settingDeprecated",
      "warning",
      "settings.yml uses the deprecated setting `repositories`. Use `resource_providers` instead."
    ),
    diagnostic(
      "environmentVariableRemoved",
      "warning",
      "CRON_SCHEDULE is no longer used; set `server.schedule.cron` in settings.yml instead. See https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule"
    ),
  ]),
  play: async (context) => {
    const alerts = await page(context).findAllByRole("alert")
    await expect(alerts).toHaveLength(2)
    await expect(alerts[0]).toHaveTextContent("1 server problem")
    await expect(alerts[1]).toHaveTextContent("2 server warnings")
  },
})

/** The schedule has not run yet: the next sync still shows. */
export const ScheduleNeverRan = meta.story({
  beforeEach: serving(MIXED, { ...ON_SCHEDULE, previousOccurrence: null }),
  play: async (context) => {
    await allRows(context)
    await waitFor(() => expect(header(context)).toHaveTextContent("next sync"))
  },
})

/** The schedule is turned off. */
export const ScheduleOff = meta.story({
  beforeEach: serving(MIXED, {
    ...ON_SCHEDULE,
    enabled: false,
    nextOccurrence: null,
  }),
  play: async (context) => {
    await allRows(context)
    await expect(
      await within(header(context)).findByText("sync schedule off")
    ).toBeVisible()
    await expect(header(context)).not.toHaveTextContent("next sync")
  },
})

/**
 * Only the schedule cannot load: an alert at the top says so, the next sync is left out, and the
 * rest shows.
 */
export const ScheduleLoadFailed = meta.story({
  beforeEach: answering(http.get(SCHEDULE, () => HttpResponse.error())),
  play: async (context) => {
    await expect(
      await page(context).findByText("Cannot load the schedule")
    ).toBeVisible()
    await allRows(context)
    await expect(header(context)).toHaveTextContent("4 instances")
    await expect(header(context)).not.toHaveTextContent("sync")
  },
})

/** The Recyclarr server cannot be reached: one alert names everything that did not load. */
export const ServerUnreachable = meta.story({
  beforeEach: answering(
    http.get(INSTANCES, () => HttpResponse.error()),
    http.get(SCHEDULE, () => HttpResponse.error()),
    http.get(DIAGNOSTICS, () => HttpResponse.error())
  ),
  play: async (context) => {
    await expect(
      await page(context).findByText(
        "Cannot load instances, the schedule, and server problems",
        {},
        { timeout: 5000 }
      )
    ).toBeVisible()
    await expect(page(context).getAllByRole("alert")).toHaveLength(1)
  },
})

/** The server's problems cannot load: an alert at the top says so, and the rest shows. */
export const ServerProblemsLoadFailed = meta.story({
  beforeEach: answering(http.get(DIAGNOSTICS, () => HttpResponse.error())),
  play: async (context) => {
    await expect(
      await page(context).findByText("Cannot load server problems")
    ).toBeVisible()
    await allRows(context)
  },
})

/** A sync that includes an instance waits or runs. */
export const Syncing = meta.story({
  beforeEach: serving([
    SONARR_MAIN,
    {
      ...RADARR_MAIN,
      activeSync: { jobId: SYNC_JOB_ID },
    },
  ]),
  play: async (context) => {
    // A running sync sorts above settled instances
    const rows = await section(context, "Instances")
    await expect(rows[0]).toHaveTextContent("radarr-main")
    await expect(within(rows[0]).getByText("Syncing")).toBeVisible()
  },
})

let syncListRequests = 0

/**
 * A sync started elsewhere ends while the page is open: the row turns from Syncing to its result
 * without a reload, and moves into the section of instances that need attention.
 */
export const SyncEnds = meta.story({
  beforeEach: [
    () => {
      syncListRequests = 0
    },
    answering(
      http.get(INSTANCES, () =>
        HttpResponse.json({
          instances: [
            SONARR_MAIN,
            ++syncListRequests < 3
              ? { ...RADARR_MAIN, activeSync: { jobId: SYNC_JOB_ID } }
              : RADARR_MAIN_PARTIAL,
          ],
        })
      )
    ),
  ],
  play: async (context) => {
    await section(context, "Instances")
    await expect(page(context).getByText("Syncing")).toBeVisible()
    const attention = await page(context).findByRole(
      "list",
      { name: "1 needs attention" },
      { timeout: 5000 }
    )
    await expect(within(attention).getByText("Partial")).toBeVisible()
    await expect(page(context).queryByText("Syncing")).toBeNull()
  },
})

/**
 * Configuration errors show as Error, with the row's usual line and no reason. Each row links to
 * the instance's panel, which lists the errors, whether or not it synced before.
 */
export const ConfigurationErrors = meta.story({
  beforeEach: serving([
    SONARR_MAIN_REJECTED,
    SONARR_ANIME_INVALID,
    RADARR_MAIN,
  ]),
  play: async (context) => {
    await section(context, "2 need attention")
    const list = page(context)
    const anime = list.getByRole("link", { name: /sonarr-anime/ })
    await expect(anime).toHaveAttribute(
      "href",
      "/instances?instance=sonarr-anime"
    )
    await expect(within(anime).getByText("Error")).toBeVisible()
    await expect(within(anime).getByText("Sonarr")).toBeVisible()
    const main = list.getByRole("link", { name: /sonarr-main/ })
    await expect(main).toHaveAttribute(
      "href",
      "/instances?instance=sonarr-main"
    )
    await expect(within(main).getByText("Error")).toBeVisible()
    await expect(main).toHaveTextContent("Sonarr · Last sync")
    await expect(list.queryByText(/configuration error/)).toBeNull()
  },
})

/**
 * Disabled instances show a Disabled badge and follow every enabled instance. Their problems do
 * not need attention until they are turned on.
 */
export const DisabledInstance = meta.story({
  beforeEach: serving([
    { ...RADARR_4K, enabled: false },
    { ...SONARR_ANIME_INVALID, enabled: false },
    RADARR_MAIN,
  ]),
  play: async (context) => {
    const rows = await section(context, "Instances")
    await expect(header(context)).toHaveTextContent("Nothing needs attention")
    await expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("radarr-main"),
      expect.stringContaining("radarr-4k"),
      expect.stringContaining("sonarr-anime"),
    ])
    await expect(within(rows[0]).queryByText("Disabled")).toBeNull()
    await expect(within(rows[1]).getByText("Disabled")).toBeVisible()
    await expect(within(rows[2]).getByText("Disabled")).toBeVisible()
  },
})
