import { http, HttpResponse, type HttpHandler } from "msw"
import { expect, userEvent, waitFor, within } from "storybook/test"

import type {
  CreateSyncJobRequest,
  DiagnosticResponse,
  InstanceResponse,
  LastSyncResponse,
  SupportedServices,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
} from "@/api/generated/recyclarr"
import { AppFrame } from "@/components/app-frame"
import {
  RADARR_4K,
  RADARR_4K_DISABLED,
  RADARR_MAIN,
  RADARR_MAIN_DISABLED,
  RENAMED_GUIDE,
  RENAMED_IN_INCLUDE,
  SAMPLE_INSTANCES,
  SAMPLE_VERSIONS,
  SONARR_ANIME_INVALID,
  SONARR_MAIN,
  SONARR_MAIN_REJECTED,
} from "@/lib/sample-instances"
import {
  answering,
  DIAGNOSTICS,
  INSTANCES,
  never,
  problem,
  providerDataLoading,
  providerDataUnavailable,
  SYNC_JOB,
  SYNC_JOBS,
  SYNC_RESULTS,
} from "@/lib/story-api"
import { body, shown, type PlayContext } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
import { InstancesPage } from "./instances-page"
import { LEFT_OUT_PROBLEM, type Queries } from "./story-fixtures"

/** The server's instances in this story; finished syncs change it like the server would. */
let stored: InstanceResponse[] = []
let diagnostics: DiagnosticResponse[] = []

/**
 * A sync job of the fake server. It stays active for `listsLeft` more instance list requests,
 * then writes each instance's last sync from `results`; an instance without a result never
 * finished.
 */
type FakeJob = {
  id: string
  names: string[]
  listsLeft: number
  results: SyncInstanceResultsResponse[]
}

let jobs: FakeJob[] = []
/** Jobs created since the page loaded; never reset, so a job ID stays unique across stories. */
let jobCount = 0
let finishedJobs = new Map<string, FakeJob>()
/** Each instance's result in its next syncs, in order; the last one repeats. */
let plannedResults: Record<string, SyncInstanceResultsResponse[]> = {}
/** How many list requests a new sync job stays active for. */
let syncLength = 2
/** Instance list requests so far in this story. */
let listRequests = 0

/** Sets the server's instances and diagnostics before a story renders. */
function seed(
  instances: InstanceResponse[],
  serverDiagnostics: DiagnosticResponse[] = []
) {
  return () => {
    stored = instances
    diagnostics = serverDiagnostics
    jobs = []
    finishedJobs = new Map()
    plannedResults = {}
    syncLength = 2
    listRequests = 0
  }
}

/**
 * Sample instances whose syncs end with `results`, after one more list request than the one that
 * shows them active. With `running`, syncs never end.
 */
function syncing(
  results: Record<string, SyncInstanceResultsResponse[]>,
  options: {
    instances?: InstanceResponse[]
    running?: boolean
    length?: number
  } = {}
) {
  return () => {
    seed(options.instances ?? SAMPLE_INSTANCES)()
    plannedResults = results
    syncLength = options.running ? Infinity : (options.length ?? 2)
  }
}

function nextResult(name: string) {
  const planned = plannedResults[name] ?? []
  return planned.length > 1 ? planned.shift() : planned[0]
}

/** Starts a job like the server: the named instances, or every instance that can sync. */
function createJob(names?: string[] | null) {
  const selected = names?.length
    ? names
    : stored
        .filter(
          (i) =>
            i.enabled && (i.status === "valid" || i.status === "changeRejected")
        )
        .map((i) => i.name)
  jobCount += 1
  const job: FakeJob = {
    // A counter, not crypto.randomUUID(), which plain HTTP to a host other than localhost lacks
    id: `job-${jobCount}`,
    names: selected,
    listsLeft: syncLength,
    results: selected.flatMap((n) => nextResult(n) ?? []),
  }
  jobs = [...jobs, job]
  return job
}

/** Counts one list request against each active job and finishes those it was the last for. */
function advanceJobs() {
  for (const job of jobs) job.listsLeft -= 1
  const done = jobs.filter((j) => j.listsLeft <= 0)
  jobs = jobs.filter((j) => j.listsLeft > 0)
  for (const job of done) {
    finishedJobs.set(job.id, job)
    stored = stored.map((instance) => {
      const result = job.results.find((r) => r.name === instance.name)
      if (!result) return instance
      const lastSync: LastSyncResponse = {
        jobId: job.id,
        finishedAt: new Date().toISOString(),
        status: result.status,
        failure: result.failure,
        serviceVersion: result.failure
          ? instance.lastSync?.serviceVersion
          : SAMPLE_VERSIONS[instance.service],
      }
      return { ...instance, lastSync }
    })
  }
}

/** The stored instances, each with the oldest active job that includes it. */
function listed(): InstanceResponse[] {
  return stored.map((instance) => {
    const job = jobs.find((j) => j.names.includes(instance.name))
    return job ? { ...instance, activeSync: { jobId: job.id } } : instance
  })
}

const notFound = (code: string, detail: string) =>
  problem(404, { problems: [{ code, detail, links: [] }] })

/** A server that keeps `stored` up to date: each list request moves its syncs on. */
const server: HttpHandler[] = [
  http.get(INSTANCES, () => {
    advanceJobs()
    return HttpResponse.json({ instances: listed() })
  }),
  http.post(SYNC_JOBS, async ({ request }) => {
    const body = (await request.json()) as CreateSyncJobRequest
    const job = createJob(body.instances)
    return HttpResponse.json(
      { id: job.id, status: "Pending", createdAt: new Date().toISOString() },
      { status: 202, headers: { Location: `${SYNC_JOBS}/${job.id}` } }
    )
  }),
  http.get(SYNC_JOB, ({ params }) => {
    const id = String(params.id)
    const status = jobs.some((j) => j.id === id)
      ? "Pending"
      : finishedJobs.has(id) && "Succeeded"
    if (!status) return notFound("syncJobNotFound", "Sync job not found.")
    return HttpResponse.json({ id, status })
  }),
  http.get(SYNC_RESULTS, ({ params }) => {
    const id = String(params.id)
    if (jobs.some((j) => j.id === id)) {
      return problem(409, {
        problems: [
          {
            code: "syncJobNotFinished",
            detail: "Sync job has not completed.",
            links: [],
          },
        ],
      })
    }
    const job = finishedJobs.get(id)
    if (!job) return notFound("syncJobNotFound", "Sync job not found.")
    const results: SyncJobResultsResponse = {
      id: job.id,
      status: job.results.some((r) => r.status !== "failed")
        ? "succeeded"
        : "failed",
      instances: job.results,
    }
    return HttpResponse.json(results)
  }),
  http.get(DIAGNOSTICS, () => HttpResponse.json({ diagnostics })),
]

const meta = preview.meta({
  component: InstancesPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      // Each story mocks its own server, so each gets its own frame
      story: { inline: false, height: "720px" },
    },
  },
  beforeEach: [seed(SAMPLE_INSTANCES), answering(...server)],
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} home={HOME} currentHref="/instances">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

const page = ({ canvasElement }: PlayContext) => body(canvasElement)

/** The card for `name`, found by its heading. */
async function card(context: PlayContext, name: string) {
  const heading = await page(context).findByText(name, {
    selector: "[data-slot=card-title]",
  })
  const element = heading.closest<HTMLElement>("[data-slot=card]")
  if (!element) throw new Error(`No card for ${name}`)
  return within(element)
}

// Page

/**
 * Instances from both sources: two YAML instances and one API instance. Cards show the status
 * badge alone; the details stay on the instance's page and in the sync results.
 */
export const Default = meta.story({
  play: async (context) => {
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.getByText("Sonarr v4.0.10")).toBeVisible()
    await expect(sonarr.getByText("Healthy")).toBeVisible()
    await expect(sonarr.getByText("recyclarr.yml")).toBeVisible()
    await expect(sonarr.queryByText(/Last sync/)).toBeNull()
    const radarr4k = await card(context, "radarr-4k")
    await expect(radarr4k.getByText("Error")).toBeVisible()
    await expect(radarr4k.queryByText(/Last sync failed/)).toBeNull()
    await expect(radarr4k.queryByText("YAML")).toBeNull()
  },
})

/** Placeholder cards while the list loads. */
export const Loading = meta.story({
  beforeEach: answering(http.get(INSTANCES, never)),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy=true]")).not.toBeNull()
  },
})

/**
 * The server started and still loads guides and templates: the hopping logo takes the place of the
 * cards, and nothing can be synced or added yet.
 */
export const LoadingProviderData = meta.story({
  beforeEach: answering(http.get(INSTANCES, providerDataLoading)),
  play: async (context) => {
    const body = page(context)
    await expect(
      await body.findByText("Loading guides and templates")
    ).toBeVisible()
    await expect(
      context.canvasElement.querySelector("[aria-busy=true]")
    ).toBeNull()
    for (const name of ["Sync all", "Add instance"]) {
      await expect(body.getByRole("button", { name })).toBeDisabled()
    }
  },
})

/**
 * The server has no guides and could not download them: the alert names the resource provider and
 * says when the server tries again. Try again is left out, since it would not restart the download.
 */
export const ProviderDataUnavailable = meta.story({
  beforeEach: answering(http.get(INSTANCES, providerDataUnavailable)),
  play: async (context) => {
    const body = page(context)
    await expect(await body.findByText("Cannot load instances")).toBeVisible()
    await expect(body.getByText(/trash-guides/)).toBeVisible()
    await expect(
      body.getByText("Recyclarr tries again every 5 minutes.")
    ).toBeVisible()
    await expect(body.queryByRole("button", { name: "Try again" })).toBeNull()
    for (const name of ["Sync all", "Add instance"]) {
      await expect(body.getByRole("button", { name })).toBeDisabled()
    }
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
    const body = page(context)
    await expect(
      await body.findByText("Loading guides and templates")
    ).toBeVisible()
    await expect(await body.findByText("Cannot load instances")).toBeVisible()
    await card(context, "sonarr-main")
    await expect(body.queryByText("Cannot load instances")).toBeNull()
    await expect(body.getByRole("button", { name: "Sync all" })).toBeEnabled()
    await expect(body.getByRole("link", { name: "Add instance" })).toBeVisible()
  },
})

/** The list cannot load; "Try again" loads it. */
export const LoadFailed = meta.story({
  tags: ["behavior"],
  beforeEach: answering(
    http.get(INSTANCES, () => HttpResponse.error(), { once: true })
  ),
  play: async (context) => {
    const body = page(context)
    await expect(await body.findByText("Cannot load instances")).toBeVisible()
    await userEvent.click(body.getByRole("button", { name: "Try again" }))
    await card(context, "sonarr-main")
  },
})

/**
 * A reverse proxy answers with its own HTML error page: the alert says something in front of the
 * server answered, with the status, instead of showing a parse error.
 */
export const LoadAnsweredByProxy = meta.story({
  beforeEach: answering(
    http.get(INSTANCES, () =>
      HttpResponse.html("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
      })
    )
  ),
  play: async (context) => {
    const body = page(context)
    await expect(await body.findByText("Cannot load instances")).toBeVisible()
    await expect(
      body.getByText(/reverse proxy, answered instead of it \(HTTP 502\)/)
    ).toBeVisible()
  },
})

/** No instances yet: a sentence and the first step. */
export const Empty = meta.story({
  beforeEach: seed([]),
  play: async (context) => {
    const body = page(context)
    await expect(await body.findByText("No instances yet")).toBeVisible()
    await expect(
      body.getAllByRole("link", { name: "Add instance" })
    ).toHaveLength(2)
  },
})

// Instance states

/** A YAML instance that never passed its checks: the card shows Error and cannot sync. */
export const InvalidYaml = meta.story({
  tags: ["behavior"],
  beforeEach: seed([SONARR_MAIN, SONARR_ANIME_INVALID]),
  play: async (context) => {
    const anime = await card(context, "sonarr-anime")
    await expect(anime.getByText("Error")).toBeVisible()
    await expect(anime.queryByText(/configuration errors/)).toBeNull()
    await expect(anime.getByRole("button", { name: "Sync now" })).toBeDisabled()
  },
})

/**
 * A YAML edit that failed its checks: the card shows Error but can still sync, because syncs keep
 * the last settings that passed.
 */
export const ChangeRejected = meta.story({
  tags: ["behavior"],
  beforeEach: seed([SONARR_MAIN_REJECTED, RADARR_MAIN]),
  play: async (context) => {
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.getByText("Error")).toBeVisible()
    await expect(sonarr.getByRole("button", { name: "Sync now" })).toBeEnabled()
  },
})

function unreadable(
  file: string,
  error: string,
  links: DiagnosticResponse["links"] = []
): DiagnosticResponse {
  return {
    id: `configFileUnreadable:${file}`,
    code: "configFileUnreadable",
    severity: "error",
    message: `${file} cannot be read`,
    links,
    data: { file, error },
  }
}

const BROKEN_YML = unreadable(
  "configs/broken.yml",
  "Mapping values are not allowed here (line 4, column 12)"
)

/**
 * A file that uses a renamed setting: its line names the upgrade guide by its title, never by its
 * address.
 */
export const FileUnreadableWithDocs = meta.story({
  tags: ["behavior"],
  beforeEach: seed(SAMPLE_INSTANCES, [
    unreadable(
      "configs/radarr.yml",
      "The `quality_profiles` element under `custom_formats` has been renamed to `assign_scores_to`.",
      [RENAMED_GUIDE]
    ),
  ]),
  play: async (context) => {
    const alert = await shown(page(context).findByRole("alert"))
    await expect(
      within(alert).getByRole("link", { name: RENAMED_GUIDE.title })
    ).toHaveAttribute("href", RENAMED_GUIDE.url)
    await expect(within(alert).queryByText(/https:/)).toBeNull()
  },
})

/** Several unreadable files share one alert, one line each. */
export const FilesUnreadable = meta.story({
  beforeEach: seed(SAMPLE_INSTANCES, [
    BROKEN_YML,
    unreadable(
      "configs/anime.yml",
      "Found duplicate key sonarr-anime (line 12, column 3)"
    ),
    unreadable("configs/4k.yml", "Access to the path is denied"),
  ]),
  play: async (context) => {
    const alert = await shown(page(context).findByRole("alert"))
    await expect(alert).toHaveTextContent("Cannot read 3 configuration files")
    await expect(within(alert).getAllByRole("listitem")).toHaveLength(3)
  },
})

// Enable and disable

/**
 * A disabled API instance: a Disabled badge under its status, and Sync now still runs it. Cards
 * of enabled instances show no badge.
 */
export const Disabled = meta.story({
  beforeEach: seed([SONARR_MAIN, RADARR_4K_DISABLED]),
  play: async (context) => {
    const radarr4k = await card(context, "radarr-4k")
    await expect(radarr4k.getByText("Disabled")).toBeVisible()
    await expect(radarr4k.getByText("Error")).toBeVisible()
    await expect(radarr4k.queryByRole("switch")).toBeNull()
    await expect(
      radarr4k.getByRole("button", { name: "Sync now" })
    ).toBeEnabled()
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.queryByText("Disabled")).toBeNull()
  },
})

/** Every instance is disabled, so Sync all has nothing to sync. */
export const AllDisabled = meta.story({
  tags: ["behavior"],
  beforeEach: seed([RADARR_MAIN_DISABLED, RADARR_4K_DISABLED]),
  play: async (context) => {
    await card(context, "radarr-4k")
    await expect(
      page(context).getByRole("button", { name: "Sync all" })
    ).toBeDisabled()
  },
})

// Syncs

const SYNC_JOB_ID = "0b6f3c1e-2a4d-4e8b-9c7f-5d1a2b3c4d5e"

const inSync = (instance: InstanceResponse): InstanceResponse => ({
  ...instance,
  activeSync: { jobId: SYNC_JOB_ID },
})

const synced = (name: string, service: SupportedServices) =>
  ({
    name,
    service,
    status: "succeeded",
    pipelines: {},
  }) as SyncInstanceResultsResponse

const syncFailed = (
  name: string,
  service: SupportedServices,
  fields: Partial<SyncInstanceResultsResponse> = {}
) =>
  ({
    name,
    service,
    status: "failed",
    pipelines: {},
    ...fields,
  }) as SyncInstanceResultsResponse

const KEY_REJECTED = syncFailed("radarr-4k", "radarr", {
  failure: "serviceUnauthenticated",
})

async function syncNow(context: PlayContext, name: string) {
  const instance = await card(context, name)
  await userEvent.click(instance.getByRole("button", { name: "Sync now" }))
  return instance
}

async function syncAll(context: PlayContext) {
  await card(context, "sonarr-main")
  await userEvent.click(page(context).getByRole("button", { name: "Sync all" }))
}

/** The alert listing instances that did not sync. */
async function syncProblems(context: PlayContext, title: string) {
  const alert = await page(context).findByRole("alert")
  await expect(alert).toHaveTextContent(title)
  return within(alert)
}

/** Waits until a card's sync button is idle again: the sync ended and the card updated. */
async function syncEnded(context: PlayContext, name: string) {
  const instance = await card(context, name)
  await instance.findByRole("button", { name: "Sync now" })
  return instance
}

/** After Sync now, the card shows the sync until it ends: a Syncing badge and a busy button. */
export const SyncRunning = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({}, { running: true }),
  play: async (context) => {
    const radarr = await syncNow(context, "radarr-main")
    const button = await radarr.findByRole("button", { name: "Syncing" })
    await expect(button).toBeDisabled()
    await expect(
      radarr.getByText("Syncing", { selector: "[data-slot=badge]" })
    ).toBeVisible()
  },
})

/** Sync now waits its turn behind a sync that already runs, and looks the same while it waits. */
export const SyncQueued = meta.story({
  tags: ["behavior"],
  beforeEach: syncing(
    {},
    {
      instances: [inSync(SONARR_MAIN), RADARR_MAIN, RADARR_4K],
      running: true,
    }
  ),
  play: async (context) => {
    const radarr = await syncNow(context, "radarr-main")
    const button = await radarr.findByRole("button", { name: "Syncing" })
    await expect(button).toBeDisabled()
  },
})

/**
 * Sync now while a sync started elsewhere, which the page has not seen yet, includes the same
 * instance. The instance shows only the older sync, so the page's own sync waits unseen behind
 * it; the page reports nothing until each ends, and neither fails.
 */
export const SyncQueuedBehindUnseen = meta.story({
  tags: ["behavior"],
  beforeEach: [
    syncing(
      { "radarr-main": [synced("radarr-main", "radarr")] },
      { length: 4 }
    ),
    answering(
      http.post(SYNC_JOBS, () => {
        // The older job ends after two list requests, before the page's own job
        createJob(["radarr-main"]).listsLeft = 2
      })
    ),
  ],
  play: async (context) => {
    const radarr = await syncNow(context, "radarr-main")
    // Once the older sync ends, the page's own sync still waits or runs
    await waitFor(() =>
      expect(
        [...finishedJobs.values()].some((j) => j.names.includes("radarr-main"))
      ).toBe(true)
    )
    await expect(radarr.getByRole("button", { name: "Syncing" })).toBeDisabled()
    await expect(page(context).queryByRole("alert")).toBeNull()
    await syncEnded(context, "radarr-main")
    await expect(page(context).queryByRole("alert")).toBeNull()
  },
})

/** A sync started elsewhere that starts and ends between two reloads of the list is reported. */
export const SyncBetweenPolls = meta.story({
  tags: ["behavior"],
  beforeEach: [
    syncing({ "radarr-4k": [KEY_REJECTED] }),
    answering(
      http.get(INSTANCES, () => {
        listRequests += 1
        // Ends on the same request that would first show it
        if (listRequests === 2) createJob(["radarr-4k"]).listsLeft = 1
      })
    ),
  ],
  play: async (context) => {
    await syncProblems(context, "1 instance did not sync")
  },
})

/** A sync that succeeds shows a pop-up, and the card's badge returns to Healthy. */
export const SyncSucceeded = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({ "radarr-main": [synced("radarr-main", "radarr")] }),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    await shown(page(context).findByText("radarr-main: synced"))
    const radarr = await syncEnded(context, "radarr-main")
    await expect(radarr.getByText("Healthy")).toBeVisible()
  },
})

/** The alert line's Details link opens the results of the sync that ran `name`, with it first. */
async function expectDetailsLink(alert: Queries, name: string) {
  const job = [...finishedJobs.values()].findLast((j) => j.names.includes(name))
  await expect(job).toBeDefined()
  await expect(
    alert.getByRole("link", { name: `Details for ${name}` })
  ).toHaveAttribute("href", `/syncs/${job?.id}?instance=${name}`)
}

/**
 * A failed sync gets an alert, titled with how many instances did not sync, and a line with the
 * reason and a link to the sync's results; the card's badge follows it.
 */
export const SyncFailed = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({ "radarr-4k": [KEY_REJECTED] }),
  play: async (context) => {
    await syncNow(context, "radarr-4k")
    const alert = await syncProblems(context, "1 instance did not sync")
    await expect(
      alert.getByText("The server rejected the API key.", { exact: false })
    ).toBeVisible()
    await expectDetailsLink(alert, "radarr-4k")
    const radarr4k = await syncEnded(context, "radarr-4k")
    await expect(radarr4k.getByText("Error")).toBeVisible()
  },
})

/**
 * A partial sync's line names the resource types that failed, leaving out the ones they stopped,
 * and links to the sync's results.
 */
export const SyncPartial = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({
    "sonarr-main": [
      syncFailed("sonarr-main", "sonarr", {
        status: "partial",
        pipelines: {
          customFormats: {
            status: "failed",
            items: [],
            deletes: [],
            outcomes: [],
          },
          qualityProfiles: {
            status: "blocked",
            blockedBy: "customFormat",
            items: [],
            outcomes: [],
          },
        },
      }),
    ],
  }),
  play: async (context) => {
    await syncNow(context, "sonarr-main")
    const alert = await syncProblems(context, "1 instance did not sync")
    await expect(
      alert.getByText("Custom Formats failed.", { exact: false })
    ).toBeVisible()
    await expect(alert.queryByText(/Quality Profiles/)).toBeNull()
    await expectDetailsLink(alert, "sonarr-main")
  },
})

/** An instance the sync never finished, such as after a server restart. */
export const SyncInterrupted = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({}),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    const alert = await syncProblems(context, "1 instance did not sync")
    await expect(
      alert.getByText("Did not finish.", { exact: false })
    ).toBeVisible()
    await expectDetailsLink(alert, "radarr-main")
  },
})

/** A sync of every instance: Sync all and each card show a spinner and are disabled. */
export const SyncAllRunning = meta.story({
  beforeEach: syncing({}, { running: true }),
  play: async (context) => {
    await syncAll(context)
    // Sync all and the three cards
    await waitFor(() =>
      expect(
        page(context).getAllByRole("button", { name: "Syncing" })
      ).toHaveLength(4)
    )
    for (const button of page(context).getAllByRole("button", {
      name: "Syncing",
    })) {
      await expect(button).toBeDisabled()
    }
  },
})

/**
 * Sync all with two failures: a pop-up for the instance that synced, and one alert, titled with
 * the count, with a line for each failure.
 */
export const SyncAllMixed = meta.story({
  beforeEach: syncing({
    "sonarr-main": [synced("sonarr-main", "sonarr")],
    "radarr-main": [
      syncFailed("radarr-main", "radarr", { failure: "serviceUnavailable" }),
    ],
    "radarr-4k": [KEY_REJECTED],
  }),
  play: async (context) => {
    await syncAll(context)
    await shown(page(context).findByText("sonarr-main: synced"))
    const alert = await syncProblems(context, "2 instances did not sync")
    await expect(alert.getAllByRole("listitem")).toHaveLength(2)
    await expectDetailsLink(alert, "radarr-main")
    await expectDetailsLink(alert, "radarr-4k")
  },
})

/**
 * Sync all leaves out a disabled instance: its card never shows the sync, and the page reports
 * nothing about it.
 */
export const SyncAllSkipsDisabled = meta.story({
  tags: ["behavior"],
  beforeEach: syncing(
    {
      "sonarr-main": [synced("sonarr-main", "sonarr")],
      "radarr-main": [synced("radarr-main", "radarr")],
    },
    { instances: [SONARR_MAIN, RADARR_MAIN, RADARR_4K_DISABLED] }
  ),
  play: async (context) => {
    await syncAll(context)
    const radarr4k = await card(context, "radarr-4k")
    await expect(
      radarr4k.getByRole("button", { name: "Sync now" })
    ).toBeEnabled()
    await shown(page(context).findByText("2 instances synced"))
    await syncEnded(context, "radarr-main")
    await expect(page(context).queryByRole("alert")).toBeNull()
  },
})

/** A sync started elsewhere (schedule, CLI, another tab) shows on its card when the page loads. */
export const SyncStartedElsewhere = meta.story({
  tags: ["behavior"],
  beforeEach: seed([SONARR_MAIN, inSync(RADARR_MAIN), RADARR_4K]),
  play: async (context) => {
    const radarr = await card(context, "radarr-main")
    await expect(radarr.getByRole("button", { name: "Syncing" })).toBeDisabled()
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.getByRole("button", { name: "Sync now" })).toBeEnabled()
  },
})

/**
 * The server refuses a sync of an instance whose settings broke since the page loaded. The sync
 * never ran, so its line has no Details link.
 */
export const SyncRejected = meta.story({
  tags: ["behavior"],
  beforeEach: answering(
    http.post(SYNC_JOBS, () =>
      problem(400, {
        title: "The sync request names instances that are left out of syncs",
        invalidInstances: [
          {
            name: "radarr-main",
            errors: [
              {
                field: "baseUrl",
                code: "invalidUrl",
                detail: "The base URL is not a valid URL.",
                links: [],
              },
            ],
          },
        ],
        problems: [LEFT_OUT_PROBLEM],
      })
    )
  ),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    const alert = await syncProblems(context, "1 instance did not sync")
    await expect(
      alert.getByText(
        "Fix its configuration first: The base URL is not a valid URL.",
        {
          exact: false,
        }
      )
    ).toBeVisible()
    await expect(alert.queryByRole("link")).toBeNull()
    const radarr = await card(context, "radarr-main")
    await expect(radarr.getByRole("button", { name: "Sync now" })).toBeEnabled()
  },
})

/**
 * The server refuses a sync of an instance whose included file uses a renamed setting: the line
 * names the upgrade guide by its title.
 */
export const SyncRejectedWithDocs = meta.story({
  tags: ["behavior"],
  beforeEach: answering(
    http.post(SYNC_JOBS, () =>
      problem(400, {
        title: "The sync request names instances that are left out of syncs",
        invalidInstances: [
          {
            name: "radarr-main",
            errors: [RENAMED_IN_INCLUDE],
          },
        ],
        problems: [LEFT_OUT_PROBLEM],
      })
    )
  ),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    const alert = await syncProblems(context, "1 instance did not sync")
    await expect(
      alert.getByRole("link", { name: RENAMED_GUIDE.title })
    ).toHaveAttribute("href", RENAMED_GUIDE.url)
    await expect(alert.queryByText(/https:/)).toBeNull()
  },
})

/** Sync all while the Recyclarr server cannot be reached. */
export const SyncUnreachable = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(SYNC_JOBS, () => HttpResponse.error())),
  play: async (context) => {
    await syncAll(context)
    const alert = await syncProblems(context, "No instances synced")
    await expect(
      alert.getByText("Cannot reach the Recyclarr server", { exact: false })
    ).toBeVisible()
  },
})

/** Dismiss removes the alert; the next failure shows it again. */
export const SyncAlertDismissed = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({ "radarr-4k": [KEY_REJECTED] }),
  play: async (context) => {
    await syncNow(context, "radarr-4k")
    const alert = await syncProblems(context, "1 instance did not sync")
    await userEvent.click(alert.getByRole("button", { name: "Dismiss" }))
    await expect(page(context).queryByRole("alert")).toBeNull()
    await syncEnded(context, "radarr-4k")
    await syncNow(context, "radarr-4k")
    await syncProblems(context, "1 instance did not sync")
  },
})

/** A later sync that succeeds removes that instance's line from the alert. */
export const SyncFixed = meta.story({
  tags: ["behavior"],
  beforeEach: syncing({
    "radarr-4k": [KEY_REJECTED, synced("radarr-4k", "radarr")],
  }),
  play: async (context) => {
    await syncNow(context, "radarr-4k")
    await syncProblems(context, "1 instance did not sync")
    await syncEnded(context, "radarr-4k")
    await syncNow(context, "radarr-4k")
    await shown(page(context).findByText("radarr-4k: synced"))
    await waitFor(() => expect(page(context).queryByRole("alert")).toBeNull())
  },
})
