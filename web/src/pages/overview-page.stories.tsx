import { http, HttpResponse } from "msw"
import { expect, userEvent, waitFor, within } from "storybook/test"

import type {
  DiagnosticResponse,
  InstanceResponse,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
  SyncScheduleResponse,
} from "@/api/generated/recyclarr"
import { AppFrame } from "@/components/app-frame"
import {
  LAST_JOB_ID,
  partial,
  RADARR_4K,
  RADARR_MAIN,
  SONARR_ANIME_INVALID,
  SONARR_MAIN,
  SONARR_MAIN_REJECTED,
} from "@/lib/sample-instances"
import {
  answering,
  DIAGNOSTICS,
  INSTANCES,
  never,
  providerDataLoading,
  providerDataUnavailable,
  SYNC_JOB,
  SYNC_JOBS,
  SYNC_RESULTS,
  SYNC_SCHEDULE,
} from "@/lib/story-api"
import { pageHeader, shown, type PlayContext } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../.storybook/preview"
import { OverviewPage } from "./overview-page"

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
    http.get(SYNC_SCHEDULE, () => HttpResponse.json(schedule)),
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
 * next scheduled sync under the title. A row with a last sync links to its results, and shows a
 * warning or note icon when that sync reported them.
 */
export const Default = meta.story({
  play: async (context) => {
    await expect(await section(context, "2 need attention")).toHaveLength(2)
    await expect(pageHeader(context)).toHaveTextContent("4 instances")
    await waitFor(() =>
      expect(pageHeader(context)).toHaveTextContent("next sync")
    )
    await expect(pageHeader(context)).not.toHaveTextContent(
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
    // Only sonarr-main's last sync reported warnings or notes; they leave it under Everything else
    await expect(
      rows.map((r) => within(r).queryByRole("img")?.ariaLabel)
    ).toEqual([undefined, undefined, "1 warning, 2 notes", undefined])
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
    await expect(pageHeader(context)).toHaveTextContent(
      "Nothing needs attention"
    )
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
 * The server started and still loads guides and templates: the hopping logo takes the place of the
 * rows, the instance count is left out, and no sync can start.
 */
export const LoadingProviderData = meta.story({
  beforeEach: answering(http.get(INSTANCES, providerDataLoading)),
  play: async (context) => {
    await expect(
      await page(context).findByText("Loading guides and templates")
    ).toBeVisible()
    await expect(
      context.canvasElement.querySelector("[aria-busy=true]")
    ).toBeNull()
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeDisabled()
  },
})

/**
 * The server has no guides and could not download them: the alert names the resource provider and
 * says when the server tries again. Try again is left out, since it would not restart the download.
 */
export const ProviderDataUnavailable = meta.story({
  beforeEach: answering(http.get(INSTANCES, providerDataUnavailable)),
  play: async (context) => {
    await expect(
      await page(context).findByText("Cannot load instances")
    ).toBeVisible()
    await expect(page(context).getByText(/trash-guides/)).toBeVisible()
    await expect(
      page(context).getByText("Recyclarr tries again every 5 minutes.")
    ).toBeVisible()
    await expect(
      page(context).queryByRole("button", { name: "Try again" })
    ).toBeNull()
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeDisabled()
  },
})

/** The page follows the server from loading to unavailable to ready without a reload. */
export const ProviderDataArrives = meta.story({
  tags: ["behavior"],
  beforeEach: answering(
    http.get(INSTANCES, providerDataLoading, { once: true }),
    http.get(INSTANCES, providerDataUnavailable, { once: true })
  ),
  play: async (context) => {
    await expect(
      await page(context).findByText("Loading guides and templates")
    ).toBeVisible()
    await expect(
      await page(context).findByText("Cannot load instances")
    ).toBeVisible()
    await expect(await section(context, "2 need attention")).toHaveLength(2)
    await expect(page(context).queryByText("Cannot load instances")).toBeNull()
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeEnabled()
  },
})

/**
 * The instance list cannot load: the instance count is left out, an alert replaces the rows, and
 * Try again loads it.
 */
export const LoadFailed = meta.story({
  tags: ["behavior"],
  beforeEach: answering(
    http.get(INSTANCES, () => HttpResponse.error(), { once: true })
  ),
  play: async (context) => {
    await expect(
      await page(context).findByText("Cannot load instances")
    ).toBeVisible()
    await waitFor(() =>
      expect(pageHeader(context)).toHaveTextContent("next sync")
    )
    await expect(pageHeader(context)).not.toHaveTextContent("instances")
    await userEvent.click(
      page(context).getByRole("button", { name: "Try again" })
    )
    await allRows(context)
  },
})

/**
 * No instances yet: the count reads 0, Sync all is disabled, and a sentence leads to the page
 * that adds them.
 */
export const Empty = meta.story({
  beforeEach: serving([]),
  play: async (context) => {
    await expect(
      await page(context).findByText("No instances yet")
    ).toBeVisible()
    await expect(
      page(context).getByRole("link", { name: "Go to Instances" })
    ).toHaveAttribute("href", "/instances")
    await expect(pageHeader(context)).toHaveTextContent("0 instances")
    await expect(pageHeader(context)).not.toHaveTextContent(
      "Nothing needs attention"
    )
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeDisabled()
  },
})

const diagnostic = (
  code: string,
  severity: DiagnosticResponse["severity"],
  message: string,
  links: DiagnosticResponse["links"] = []
): DiagnosticResponse => ({ id: code, code, severity, message, links })

const CRON_GUIDE = {
  title: "v9.0 upgrade guide",
  url: "https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule",
}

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
      "CRON_SCHEDULE is no longer used; set `server.schedule.cron` in settings.yml instead.",
      [CRON_GUIDE]
    ),
  ]),
  play: async (context) => {
    const alerts = await page(context).findAllByRole("alert")
    await expect(alerts).toHaveLength(2)
    await expect(alerts[0]).toHaveTextContent("1 server problem")
    await expect(alerts[1]).toHaveTextContent("2 server warnings")
    await expect(
      within(alerts[1]).getByRole("link", { name: CRON_GUIDE.title })
    ).toHaveAttribute("href", CRON_GUIDE.url)
    await expect(within(alerts[1]).queryByText(/https:/)).toBeNull()
  },
})

/** The schedule is turned off. */
export const ScheduleOff = meta.story({
  tags: ["behavior"],
  beforeEach: serving(MIXED, {
    ...ON_SCHEDULE,
    enabled: false,
    nextOccurrence: null,
  }),
  play: async (context) => {
    await allRows(context)
    await expect(
      await within(pageHeader(context)).findByText("sync schedule off")
    ).toBeVisible()
    await expect(pageHeader(context)).not.toHaveTextContent("next sync")
  },
})

/**
 * Only the schedule cannot load: an alert at the top says so, the next sync is left out, and the
 * rest shows.
 */
export const ScheduleLoadFailed = meta.story({
  beforeEach: answering(http.get(SYNC_SCHEDULE, () => HttpResponse.error())),
  play: async (context) => {
    await expect(
      await page(context).findByText("Cannot load the schedule")
    ).toBeVisible()
    await allRows(context)
    await expect(pageHeader(context)).toHaveTextContent("4 instances")
    await expect(pageHeader(context)).not.toHaveTextContent("sync")
  },
})

/** The Recyclarr server cannot be reached: one alert names everything that did not load. */
export const ServerUnreachable = meta.story({
  beforeEach: answering(
    http.get(INSTANCES, () => HttpResponse.error()),
    http.get(SYNC_SCHEDULE, () => HttpResponse.error()),
    http.get(DIAGNOSTICS, () => HttpResponse.error())
  ),
  play: async (context) => {
    await expect(
      await page(context).findByText(
        "Cannot load instances, the schedule, and server problems"
      )
    ).toBeVisible()
    await expect(page(context).getAllByRole("alert")).toHaveLength(1)
  },
})

/** A sync that includes an instance waits or runs. */
export const Syncing = meta.story({
  tags: ["behavior"],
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
  tags: ["behavior"],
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
    const rows = await section(context, "Instances")
    await expect(within(rows[0]).getByText("Syncing")).toBeVisible()
    const attention = await page(context).findByRole("list", {
      name: "1 needs attention",
    })
    await expect(within(attention).getByText("Partial")).toBeVisible()
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeEnabled()
  },
})

/**
 * Configuration errors show as Error, with the row's usual line and no reason. Each row links to
 * the instance's panel, which lists the errors, whether or not it synced before, so it shows no
 * warning or note icon for that sync.
 */
export const ConfigurationErrors = meta.story({
  tags: ["behavior"],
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
    // Its last sync had a warning, but the row leads to the settings, not that sync
    await expect(within(main).queryByRole("img")).toBeNull()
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
    await expect(pageHeader(context)).toHaveTextContent(
      "Nothing needs attention"
    )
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

// Sync all

/** Instance list requests since Sync all started; none before it. */
let listsSinceSyncAll: number | undefined

const result = (
  instance: InstanceResponse,
  status: SyncInstanceResultsResponse["status"],
  fields: Partial<SyncInstanceResultsResponse> = {}
) =>
  ({
    name: instance.name,
    service: instance.service,
    status,
    pipelines: {},
    ...fields,
  }) as SyncInstanceResultsResponse

/**
 * A server whose Sync all includes every instance: the list request right after the start shows
 * it running, and the one after that shows its `results` as each instance's last sync. With
 * `running`, the sync never ends.
 */
function syncAllServing(
  instances: InstanceResponse[],
  results: SyncInstanceResultsResponse[],
  options: { running?: boolean } = {}
) {
  const ended = () =>
    !options.running && listsSinceSyncAll !== undefined && listsSinceSyncAll > 1
  const listed = () =>
    instances.map((instance): InstanceResponse => {
      if (listsSinceSyncAll === undefined) return instance
      if (!ended()) return { ...instance, activeSync: { jobId: SYNC_JOB_ID } }
      const done = results.find((r) => r.name === instance.name)
      if (!done) return instance
      return {
        ...instance,
        lastSync: {
          jobId: SYNC_JOB_ID,
          finishedAt: new Date().toISOString(),
          status: done.status,
          failure: done.failure,
        },
      }
    })
  return [
    () => {
      listsSinceSyncAll = undefined
    },
    answering(
      http.get(INSTANCES, () => {
        if (listsSinceSyncAll !== undefined) listsSinceSyncAll += 1
        return HttpResponse.json({ instances: listed() })
      }),
      http.post(SYNC_JOBS, () => {
        listsSinceSyncAll = 0
        return HttpResponse.json(
          {
            id: SYNC_JOB_ID,
            status: "Pending",
            createdAt: new Date().toISOString(),
          },
          { status: 202 }
        )
      }),
      http.get(SYNC_JOB, () =>
        HttpResponse.json({
          id: SYNC_JOB_ID,
          status: ended() ? "Succeeded" : "Running",
        })
      ),
      http.get(SYNC_RESULTS, () => {
        const body: SyncJobResultsResponse = {
          id: SYNC_JOB_ID,
          status: results.every((r) => r.status === "succeeded")
            ? "succeeded"
            : "failed",
          instances: results,
        }
        return HttpResponse.json(body)
      })
    ),
  ]
}

async function syncAll(context: PlayContext) {
  await allRows(context)
  await userEvent.click(page(context).getByRole("button", { name: "Sync all" }))
}

/** Sync all runs: the button shows a spinner and is disabled, and every row shows Syncing. */
export const SyncAllRunning = meta.story({
  beforeEach: syncAllServing([SONARR_MAIN, RADARR_MAIN], [], {
    running: true,
  }),
  play: async (context) => {
    await syncAll(context)
    await expect(
      await page(context).findByRole("button", { name: "Syncing" })
    ).toBeDisabled()
    const rows = await section(context, "Instances")
    for (const row of rows) {
      await expect(within(row).getByText("Syncing")).toBeVisible()
    }
  },
})

/** Sync all ends and every instance synced: a pop-up says so, and no alert shows. */
export const SyncAllSucceeded = meta.story({
  tags: ["behavior"],
  beforeEach: syncAllServing(
    [SONARR_MAIN, RADARR_MAIN],
    [result(SONARR_MAIN, "succeeded"), result(RADARR_MAIN, "succeeded")]
  ),
  play: async (context) => {
    await syncAll(context)
    await shown(page(context).findByText("2 instances synced"))
    await expect(
      await page(context).findByRole("button", { name: "Sync all" })
    ).toBeEnabled()
    await expect(page(context).queryByRole("alert")).toBeNull()
  },
})

/**
 * Sync all ends with a failure: a pop-up for the instance that synced, an alert with the reason
 * and a link to the results for the one that did not, and that row moves under need attention.
 */
export const SyncAllFailed = meta.story({
  beforeEach: syncAllServing(
    [SONARR_MAIN, RADARR_MAIN],
    [
      result(SONARR_MAIN, "succeeded"),
      result(RADARR_MAIN, "failed", { failure: "serviceUnavailable" }),
    ]
  ),
  play: async (context) => {
    await syncAll(context)
    await shown(page(context).findByText("sonarr-main: synced"))
    const alert = await page(context).findByRole("alert")
    await expect(alert).toHaveTextContent("1 instance did not sync")
    await expect(
      within(alert).getByRole("link", { name: "Details for radarr-main" })
    ).toHaveAttribute("href", `/syncs/${SYNC_JOB_ID}?instance=radarr-main`)
    const attention = await section(context, "1 needs attention")
    await expect(attention[0]).toHaveTextContent("radarr-main")
  },
})

/** The server cannot start Sync all: one alert line for all instances says why. */
export const SyncAllRefused = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(SYNC_JOBS, () => HttpResponse.error())),
  play: async (context) => {
    await syncAll(context)
    const alert = await page(context).findByRole("alert")
    await expect(alert).toHaveTextContent("No instances synced")
    await expect(alert).toHaveTextContent("Cannot reach the Recyclarr server")
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeEnabled()
  },
})
