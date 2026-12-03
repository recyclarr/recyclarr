import type { Meta, StoryObj } from "@storybook/react-vite"
import { delay, http, HttpResponse, type HttpHandler } from "msw"
import { expect, userEvent, waitFor, within } from "storybook/test"

import type {
  CreateSyncJobRequest,
  DiagnosticResponse,
  InstanceResponse,
  LastSyncResponse,
  SupportedServices,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
  TestInstanceRequest,
  TestSavedInstanceRequest,
} from "@/api/generated/recyclarr"
import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { NAV } from "@/navigation"

import { InstancesPage } from "./instances-page"

const INSTANCES = "/api/v1/instances"
const INSTANCE = "/api/v1/instances/:name"
const DIAGNOSTICS = "/api/v1/diagnostics"
const TEST_UNSAVED = "/api/v1/instances/test"
const TEST_SAVED = "/api/v1/instances/:name/test"
const SYNC_JOBS = "/api/v1/sync/jobs"
const SYNC_JOB = "/api/v1/sync/jobs/:id"
const SYNC_RESULTS = "/api/v1/sync/jobs/:id/results"

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString()

const LAST_JOB_ID = "5e2d8a41-7c3b-4f60-9e1d-2a8b6c4f0d73"

const succeeded = (serviceVersion: string): LastSyncResponse => ({
  jobId: LAST_JOB_ID,
  finishedAt: minutesAgo(5),
  status: "succeeded",
  serviceVersion,
})

const failed = (failure: LastSyncResponse["failure"]): LastSyncResponse => ({
  jobId: LAST_JOB_ID,
  finishedAt: minutesAgo(2 * 24 * 60),
  status: "failed",
  failure,
})

const SONARR_MAIN: InstanceResponse = {
  name: "sonarr-main",
  service: "sonarr",
  source: "yaml",
  baseUrl: "http://sonarr:8989",
  file: "recyclarr.yml",
  status: "valid",
  errors: [],
  lastSync: succeeded("4.0.10"),
}

const RADARR_MAIN: InstanceResponse = {
  name: "radarr-main",
  service: "radarr",
  source: "yaml",
  baseUrl: "http://radarr:7878",
  file: "configs/radarr.yml",
  status: "valid",
  errors: [],
  lastSync: succeeded("5.14.0"),
}

const RADARR_4K: InstanceResponse = {
  name: "radarr-4k",
  service: "radarr",
  source: "api",
  baseUrl: "http://radarr-4k:7878",
  status: "valid",
  errors: [],
  lastSync: failed("serviceUnavailable"),
}

const SAMPLE_INSTANCES = [SONARR_MAIN, RADARR_MAIN, RADARR_4K]

/** The server's instances in this story; the write handlers change it like the server would. */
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
        .filter((i) => i.status === "valid" || i.status === "changeRejected")
        .map((i) => i.name)
  const job: FakeJob = {
    id: crypto.randomUUID(),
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

function problem(status: number, body: object) {
  return HttpResponse.json(
    { status, ...body },
    { status, headers: { "Content-Type": "application/problem+json" } }
  )
}

const writeRejected = () =>
  problem(409, {
    title: "Conflict",
    problems: [
      {
        field: "baseUrl",
        code: "baseUrlShared",
        detail: "Shares its base URL with sonarr-main",
        data: { instances: ["sonarr-main"] },
      },
    ],
  })

const notFound = (code: string, detail: string) =>
  problem(404, { problems: [{ code, detail }] })

const never = async () => {
  await delay("infinite")
}

function findStored(name: unknown) {
  const key = String(name).toLowerCase()
  return stored.find((i) => i.name.toLowerCase() === key)
}

// The base URL the sample connection test cannot reach, as radarr-4k's last sync could not
const UNREACHABLE_URL = "http://radarr-4k:7878"
const SAMPLE_VERSIONS = { sonarr: "4.0.10", radarr: "5.14.0" }

/**
 * A server that keeps `stored` up to date: writes change what the next list request returns,
 * so a saved or deleted instance shows in the cards after the page reloads the list.
 */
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
  http.post(INSTANCES, async ({ request }) => {
    const body = (await request.json()) as InstanceResponse
    const created: InstanceResponse = {
      name: body.name,
      service: body.service,
      source: "api",
      baseUrl: body.baseUrl,
      status: "valid",
      errors: [],
    }
    stored = [...stored, created]
    return HttpResponse.json(created, {
      status: 201,
      headers: { Location: `${INSTANCES}/${created.name}` },
    })
  }),
  http.patch(INSTANCE, async ({ params, request }) => {
    const current = findStored(params.name)
    if (!current) {
      return notFound("instanceNotFound", "No instance has this name.")
    }
    const body = (await request.json()) as Partial<InstanceResponse>
    const changed: InstanceResponse = {
      ...current,
      name: body.name ?? current.name,
      baseUrl: body.baseUrl ?? current.baseUrl,
      status: "valid",
      errors: [],
    }
    stored = stored.map((i) => (i === current ? changed : i))
    return HttpResponse.json(changed)
  }),
  http.delete(INSTANCE, ({ params }) => {
    stored = stored.filter((i) => i !== findStored(params.name))
    return new HttpResponse(null, { status: 204 })
  }),
  http.post(TEST_UNSAVED, async ({ request }) => {
    const body = (await request.json()) as TestInstanceRequest
    return connectionResult(body.service ?? "sonarr", body.baseUrl)
  }),
  http.post(TEST_SAVED, async ({ params, request }) => {
    const current = findStored(params.name)
    if (!current) {
      return notFound("instanceNotFound", "No instance has this name.")
    }
    const body = (await request.json()) as TestSavedInstanceRequest
    return connectionResult(current.service, body.baseUrl ?? current.baseUrl)
  }),
]

/** A connection test answer: unreachable for `UNREACHABLE_URL`, otherwise the sample version. */
function connectionResult(service: SupportedServices, baseUrl?: string | null) {
  if (baseUrl?.replace(/\/+$/, "") === UNREACHABLE_URL) {
    return problem(502, { failure: "serviceUnavailable" })
  }
  return HttpResponse.json({ version: SAMPLE_VERSIONS[service] })
}

/** The sample server with `overrides` answering first. */
const serverWith = (...overrides: HttpHandler[]) => ({
  msw: [...overrides, ...server],
})

const meta = {
  component: InstancesPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: [
          "Every Sonarr and Radarr instance the server knows, with add, edit, and delete for",
          "API instances. Each story shows one state, with server responses mocked per story.",
        ].join(" "),
      },
      // Panels and dialogs cover the page, so each story gets its own frame
      story: { inline: false, height: "720px" },
    },
    msw: server,
  },
  beforeEach: seed(SAMPLE_INSTANCES),
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} currentHref="/instances">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
} satisfies Meta<typeof InstancesPage>

export default meta
type Story = StoryObj<typeof meta>
type PlayContext = Parameters<NonNullable<Story["play"]>>[0]

/** Panels, dialogs, and pop-ups render outside the story root. */
function page({ canvasElement }: PlayContext) {
  return within(canvasElement.ownerDocument.body)
}

/** Waits until `element` is visible: panels, dialogs, and pop-ups fade in. */
async function shown(element: Promise<HTMLElement>) {
  const found = await element
  await waitFor(() => expect(found).toBeVisible())
  return found
}

/** Opens the panel from a card: "Edit" for an API instance, "View" for a YAML instance. */
async function openPanel(
  context: PlayContext,
  action: "Edit" | "View",
  name: string
) {
  const body = page(context)
  await userEvent.click(
    await body.findByRole("button", { name: `${action} ${name}` })
  )
  return within(await shown(body.findByRole("dialog")))
}

const openEdit = (context: PlayContext, name: string) =>
  openPanel(context, "Edit", name)

/**
 * Waits until the open panel or dialog is gone. It stays in the page while it fades out, and
 * hides the rest of the page from queries and the accessibility check until then. Under the full
 * test run's load the fade can take over a second, so the wait allows longer than the default.
 */
async function closed(context: PlayContext, role: "dialog" | "alertdialog") {
  await waitFor(() => expect(page(context).queryByRole(role)).toBeNull(), {
    timeout: 5000,
  })
}

async function openAdd(context: PlayContext) {
  const body = page(context)
  await body.findByRole("button", { name: "View sonarr-main" })
  await userEvent.click(body.getByRole("button", { name: "Add instance" }))
  return within(await shown(body.findByRole("dialog")))
}

async function fillNewInstance(context: PlayContext) {
  const panel = await openAdd(context)
  await userEvent.type(panel.getByLabelText("Name"), "sonarr-anime")
  await userEvent.click(panel.getByLabelText("Service"))
  await userEvent.click(
    await page(context).findByRole("option", { name: "Sonarr" })
  )
  await userEvent.type(
    panel.getByLabelText("Base URL"),
    "http://sonarr-anime:8989"
  )
  await userEvent.type(panel.getByLabelText("API key"), "a1b2c3d4e5f6")
  return panel
}

async function openDelete(context: PlayContext, name: string) {
  const body = page(context)
  await userEvent.click(
    await body.findByRole("button", { name: `Delete ${name}` })
  )
  return within(await shown(body.findByRole("alertdialog")))
}

/** The card for `name`, found by its heading. */
async function card(context: PlayContext, name: string) {
  const heading = await page(context).findByText(name, {
    selector: "[data-slot=card-title]",
  })
  const element = heading.closest<HTMLElement>("[data-slot=card]")
  if (!element) throw new Error(`No card for ${name}`)
  return within(element)
}

async function save(panel: ReturnType<typeof within>) {
  await userEvent.click(panel.getByRole("button", { name: "Save" }))
}

/** Waits for a pop-up message with this text. */
async function expectToast(context: PlayContext, text: string) {
  await shown(page(context).findByText(text))
}

// Page

/** Instances from both sources: two YAML instances and one API instance. */
export const Default: Story = {
  play: async (context) => {
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.getByText("Sonarr v4.0.10")).toBeVisible()
    await expect(sonarr.getByText("Healthy")).toBeVisible()
    await expect(sonarr.getByText("recyclarr.yml")).toBeVisible()
    await expect(sonarr.getByText("Last sync 5 minutes ago")).toBeVisible()
    const radarr4k = await card(context, "radarr-4k")
    await expect(radarr4k.getByText("Unreachable")).toBeVisible()
    await expect(radarr4k.queryByText("YAML")).toBeNull()
  },
}

/** Placeholder cards while the list loads. */
export const Loading: Story = {
  parameters: serverWith(http.get(INSTANCES, never)),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[aria-busy=true]")).not.toBeNull()
  },
}

/** The list cannot load; "Try again" loads it. */
export const LoadFailed: Story = {
  parameters: serverWith(
    http.get(INSTANCES, () => HttpResponse.error(), { once: true })
  ),
  play: async (context) => {
    const body = page(context)
    await expect(await body.findByText("Cannot load instances")).toBeVisible()
    await userEvent.click(body.getByRole("button", { name: "Try again" }))
    await card(context, "sonarr-main")
  },
}

/** No instances yet: a sentence and the first step. */
export const Empty: Story = {
  beforeEach: seed([]),
  play: async (context) => {
    const body = page(context)
    await expect(await body.findByText("No instances yet")).toBeVisible()
    await expect(
      body.getAllByRole("button", { name: "Add instance" })
    ).toHaveLength(2)
  },
}

// Instance states

const BASE_URL_CLASH = {
  field: "baseUrl",
  code: "baseUrlShared",
  detail: "Shares its base URL with radarr-main",
  data: { instances: ["radarr-main"] },
}

/**
 * A YAML instance that never passed its checks: the card shows the effect and the error count,
 * and View lists the errors above plain-text settings.
 */
export const InvalidYaml: Story = {
  beforeEach: seed([
    SONARR_MAIN,
    {
      name: "sonarr-anime",
      service: "sonarr",
      source: "yaml",
      baseUrl: null,
      file: "configs/anime.yml",
      status: "leftOut",
      errors: [
        {
          field: "baseUrl",
          code: "valueRequired",
          detail: "base_url must be set",
        },
        {
          field: "apiKey",
          code: "valueRequired",
          detail: "api_key must be set",
        },
      ],
    },
  ]),
  play: async (context) => {
    const anime = await card(context, "sonarr-anime")
    await expect(anime.getByText("Has errors")).toBeVisible()
    await expect(anime.getByText("Not syncing until fixed.")).toBeVisible()
    await expect(
      anime.getByText("2 errors: open View to see them.")
    ).toBeVisible()
    await expect(anime.getByRole("button", { name: "Sync now" })).toBeDisabled()
    const panel = await openPanel(context, "View", "sonarr-anime")
    await expect(panel.getByText("api_key must be set")).toBeVisible()
    await expect(panel.getByText("Not set in the file")).toBeVisible()
    await expect(panel.queryByRole("textbox")).toBeNull()
  },
}

const invalidApi = seed([
  SONARR_MAIN,
  {
    ...RADARR_4K,
    status: "leftOut",
    errors: [BASE_URL_CLASH],
    lastSync: null,
  },
])

/**
 * An API instance that fails a check added by an upgrade: the card points to Edit, which shows
 * the error under the field it is about.
 */
export const InvalidApi: Story = {
  beforeEach: invalidApi,
  play: async (context) => {
    const radarr4k = await card(context, "radarr-4k")
    await expect(
      radarr4k.getByText("1 error: open Edit to see it.")
    ).toBeVisible()
    const panel = await openEdit(context, "radarr-4k")
    await expect(panel.getByLabelText("Base URL")).toHaveAccessibleDescription(
      BASE_URL_CLASH.detail
    )
    await expect(panel.getByLabelText("Base URL")).toHaveAttribute(
      "aria-invalid",
      "true"
    )
  },
}

/** Saving a fix to an invalid API instance makes it valid again. */
export const InvalidApiFixed: Story = {
  beforeEach: invalidApi,
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    const baseUrl = panel.getByLabelText("Base URL")
    await userEvent.clear(baseUrl)
    await userEvent.type(baseUrl, "http://radarr-uhd:7878")
    await expect(baseUrl).not.toHaveAttribute("aria-invalid")
    await save(panel)
    await expectToast(context, "radarr-4k: saved")
    await closed(context, "dialog")
    const radarr4k = await card(context, "radarr-4k")
    await waitFor(() => expect(radarr4k.queryByText("Has errors")).toBeNull())
  },
}

/** A YAML edit that failed its checks: syncs keep the last settings that passed. */
export const ChangeRejected: Story = {
  beforeEach: seed([
    { ...SONARR_MAIN, status: "changeRejected", errors: [BASE_URL_CLASH] },
    RADARR_MAIN,
  ]),
  play: async (context) => {
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.getByText("Has errors")).toBeVisible()
    await expect(
      sonarr.getByText("Syncing the last working settings until fixed.")
    ).toBeVisible()
    await expect(sonarr.getByRole("button", { name: "Sync now" })).toBeEnabled()
    const panel = await openPanel(context, "View", "sonarr-main")
    await expect(panel.getByText(BASE_URL_CLASH.detail)).toBeVisible()
  },
}

function unreadable(file: string, error: string): DiagnosticResponse {
  return {
    id: `configFileUnreadable:${file}`,
    code: "configFileUnreadable",
    severity: "error",
    message: `${file} cannot be read`,
    data: { file, error },
  }
}

const BROKEN_YML = unreadable(
  "configs/broken.yml",
  "Mapping values are not allowed here (line 4, column 12)"
)

/** A YAML file the server cannot read: an alert above the cards names it and its error. */
export const FileUnreadable: Story = {
  beforeEach: seed(SAMPLE_INSTANCES, [BROKEN_YML]),
  play: async (context) => {
    const alert = await shown(page(context).findByRole("alert"))
    await expect(alert).toHaveTextContent("Cannot read a configuration file")
    await expect(alert).toHaveTextContent(
      "configs/broken.yml — Mapping values are not allowed here"
    )
  },
}

/** Several unreadable files share one alert, one line each. */
export const FilesUnreadable: Story = {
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
}

/** A new instance: no version, no health badge, and "Never synced". */
export const NeverSynced: Story = {
  beforeEach: seed([{ ...RADARR_4K, lastSync: null }]),
  play: async (context) => {
    const radarr4k = await card(context, "radarr-4k")
    await expect(radarr4k.getByText("Never synced")).toBeVisible()
    await expect(radarr4k.getByText("Radarr")).toBeVisible()
    await expect(radarr4k.queryByText("Unreachable")).toBeNull()
  },
}

/** The last sync failed because the service refused the API key. */
export const KeyRejectedBadge: Story = {
  beforeEach: seed([
    { ...RADARR_4K, lastSync: failed("serviceUnauthenticated") },
  ]),
  play: async (context) => {
    const radarr4k = await card(context, "radarr-4k")
    await expect(radarr4k.getByText("Key rejected")).toBeVisible()
  },
}

/** The last sync failed for another reason, such as an unsupported version. */
export const SyncFailedBadge: Story = {
  beforeEach: seed([{ ...RADARR_4K, lastSync: failed("serviceIncompatible") }]),
  play: async (context) => {
    const radarr4k = await card(context, "radarr-4k")
    await expect(radarr4k.getByText("Sync failed")).toBeVisible()
  },
}

// Syncs

const SYNC_JOB_ID = "0b6f3c1e-2a4d-4e8b-9c7f-5d1a2b3c4d5e"

const inSync = (instance: InstanceResponse): InstanceResponse => ({
  ...instance,
  activeSync: { jobId: SYNC_JOB_ID },
})

/** A sync ends after the next poll, a second later; its result can take a few polls to show. */
const SYNC_WAIT = { timeout: 5000 }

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
async function syncProblems(
  context: PlayContext,
  title: string,
  wait = SYNC_WAIT
) {
  const alert = await page(context).findByRole("alert", {}, wait)
  await expect(alert).toHaveTextContent(title)
  return within(alert)
}

/** Waits until a card's sync button is idle again: the sync ended and the card updated. */
async function syncEnded(context: PlayContext, name: string, wait = SYNC_WAIT) {
  const instance = await card(context, name)
  await instance.findByRole("button", { name: "Sync now" }, wait)
  return instance
}

/** After Sync now, the card shows the sync until it ends. */
export const SyncRunning: Story = {
  beforeEach: syncing({}, { running: true }),
  play: async (context) => {
    const radarr = await syncNow(context, "radarr-main")
    const button = await radarr.findByRole("button", { name: "Syncing" })
    await expect(button).toBeDisabled()
  },
}

/** Sync now waits its turn behind a sync that already runs, and looks the same while it waits. */
export const SyncQueued: Story = {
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
}

/**
 * Sync now while a sync started elsewhere, which the page has not seen yet, includes the same
 * instance. The instance shows only the older sync, so the page's own sync waits unseen behind
 * it; the page reports nothing until each ends, and neither fails.
 */
export const SyncQueuedBehindUnseen: Story = {
  beforeEach: syncing(
    { "radarr-main": [synced("radarr-main", "radarr")] },
    { length: 4 }
  ),
  parameters: serverWith(
    http.post(SYNC_JOBS, () => {
      // The older job ends after two list requests, before the page's own job
      createJob(["radarr-main"]).listsLeft = 2
    })
  ),
  play: async (context) => {
    const radarr = await syncNow(context, "radarr-main")
    // The older sync ended; the page's own sync still waits or runs
    await radarr.findByText("Last sync now", {}, SYNC_WAIT)
    await expect(radarr.getByRole("button", { name: "Syncing" })).toBeDisabled()
    await expect(page(context).queryByRole("alert")).toBeNull()
    await syncEnded(context, "radarr-main", SYNC_WAIT)
    await expect(page(context).queryByRole("alert")).toBeNull()
  },
}

/** A sync started elsewhere that starts and ends between two reloads of the list is reported. */
export const SyncBetweenPolls: Story = {
  beforeEach: syncing({ "radarr-4k": [KEY_REJECTED] }),
  parameters: serverWith(
    http.get(INSTANCES, () => {
      listRequests += 1
      // Ends on the same request that would first show it
      if (listRequests === 2) createJob(["radarr-4k"]).listsLeft = 1
    })
  ),
  play: async (context) => {
    await syncProblems(context, "radarr-4k did not sync", { timeout: 10000 })
  },
}

/** A sync that succeeds shows a pop-up and the card's new last sync time. */
export const SyncSucceeded: Story = {
  beforeEach: syncing({ "radarr-main": [synced("radarr-main", "radarr")] }),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    await shown(page(context).findByText("radarr-main: synced", {}, SYNC_WAIT))
    const radarr = await syncEnded(context, "radarr-main")
    await expect(radarr.getByText("Last sync now")).toBeVisible()
  },
}

/** A failed sync gets an alert line with the reason, and the card's badge follows it. */
export const SyncFailed: Story = {
  beforeEach: syncing({ "radarr-4k": [KEY_REJECTED] }),
  play: async (context) => {
    await syncNow(context, "radarr-4k")
    const alert = await syncProblems(context, "radarr-4k did not sync")
    await expect(
      alert.getByText("The server rejected the API key.", { exact: false })
    ).toBeVisible()
    const radarr4k = await syncEnded(context, "radarr-4k")
    await expect(radarr4k.getByText("Key rejected")).toBeVisible()
  },
}

/** A partial sync lists the parts that did not sync. */
export const SyncPartial: Story = {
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
    const alert = await syncProblems(context, "sonarr-main did not sync")
    await expect(
      alert.getByText(
        "Custom formats failed; quality profiles did not run because custom formats did not sync.",
        { exact: false }
      )
    ).toBeVisible()
  },
}

/** An instance the sync never finished, such as after a server restart. */
export const SyncInterrupted: Story = {
  beforeEach: syncing({}),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    const alert = await syncProblems(context, "radarr-main did not sync")
    await expect(
      alert.getByText("The sync stopped before radarr-main finished.", {
        exact: false,
      })
    ).toBeVisible()
  },
}

/** A sync of every instance: Sync all and each card show a spinner and are disabled. */
export const SyncAllRunning: Story = {
  beforeEach: syncing({}, { running: true }),
  play: async (context) => {
    await syncAll(context)
    // Sync all and the three cards
    await waitFor(
      () =>
        expect(
          page(context).getAllByRole("button", { name: "Syncing" })
        ).toHaveLength(4),
      SYNC_WAIT
    )
    for (const button of page(context).getAllByRole("button", {
      name: "Syncing",
    })) {
      await expect(button).toBeDisabled()
    }
  },
}

/** Sync all with one failure: one pop-up for the instances that synced, one alert line. */
export const SyncAllMixed: Story = {
  beforeEach: syncing({
    "sonarr-main": [synced("sonarr-main", "sonarr")],
    "radarr-main": [synced("radarr-main", "radarr")],
    "radarr-4k": [KEY_REJECTED],
  }),
  play: async (context) => {
    await syncAll(context)
    await shown(page(context).findByText("2 instances synced", {}, SYNC_WAIT))
    const alert = await syncProblems(context, "radarr-4k did not sync")
    await expect(alert.getAllByRole("listitem")).toHaveLength(1)
  },
}

/** A sync started elsewhere (schedule, CLI, another tab) shows on its card when the page loads. */
export const SyncStartedElsewhere: Story = {
  beforeEach: seed([SONARR_MAIN, inSync(RADARR_MAIN), RADARR_4K]),
  play: async (context) => {
    const radarr = await card(context, "radarr-main")
    await expect(radarr.getByRole("button", { name: "Syncing" })).toBeDisabled()
    const sonarr = await card(context, "sonarr-main")
    await expect(sonarr.getByRole("button", { name: "Sync now" })).toBeEnabled()
  },
}

/** The server refuses a sync of an instance whose settings broke since the page loaded. */
export const SyncRejected: Story = {
  parameters: serverWith(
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
              },
            ],
          },
        ],
        problems: [
          {
            field: "instances",
            code: "instanceLeftOut",
            detail:
              "Instance radarr-main is left out of syncs until its errors are fixed.",
            data: { instance: "radarr-main" },
          },
        ],
      })
    )
  ),
  play: async (context) => {
    await syncNow(context, "radarr-main")
    const alert = await syncProblems(context, "radarr-main did not sync")
    await expect(
      alert.getByText(
        "Fix its settings first: The base URL is not a valid URL.",
        {
          exact: false,
        }
      )
    ).toBeVisible()
    const radarr = await card(context, "radarr-main")
    await expect(radarr.getByRole("button", { name: "Sync now" })).toBeEnabled()
  },
}

/** Sync all while the Recyclarr server cannot be reached. */
export const SyncUnreachable: Story = {
  parameters: serverWith(http.post(SYNC_JOBS, () => HttpResponse.error())),
  play: async (context) => {
    await syncAll(context)
    const alert = await syncProblems(context, "All instances did not sync")
    await expect(
      alert.getByText("Cannot reach the Recyclarr server", { exact: false })
    ).toBeVisible()
  },
}

/** Dismiss removes the alert; the next failure shows it again. */
export const SyncAlertDismissed: Story = {
  beforeEach: syncing({ "radarr-4k": [KEY_REJECTED] }),
  play: async (context) => {
    await syncNow(context, "radarr-4k")
    const alert = await syncProblems(context, "radarr-4k did not sync")
    await userEvent.click(alert.getByRole("button", { name: "Dismiss" }))
    await expect(page(context).queryByRole("alert")).toBeNull()
    await syncEnded(context, "radarr-4k")
    await syncNow(context, "radarr-4k")
    await syncProblems(context, "radarr-4k did not sync")
  },
}

/** A later sync that succeeds removes that instance's line from the alert. */
export const SyncFixed: Story = {
  beforeEach: syncing({
    "radarr-4k": [KEY_REJECTED, synced("radarr-4k", "radarr")],
  }),
  play: async (context) => {
    await syncNow(context, "radarr-4k")
    await syncProblems(context, "radarr-4k did not sync")
    await syncEnded(context, "radarr-4k")
    await syncNow(context, "radarr-4k")
    await shown(page(context).findByText("radarr-4k: synced", {}, SYNC_WAIT))
    await waitFor(
      () => expect(page(context).queryByRole("alert")).toBeNull(),
      SYNC_WAIT
    )
  },
}

// Add panel

/** The empty add form. */
export const AddPanel: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await expect(panel.getByLabelText("Name")).toHaveValue("")
    await expect(panel.queryByText("Leave blank")).toBeNull()
  },
}

/** Saving an empty form names each missing field under it. */
export const AddInvalid: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await save(panel)
    await expect(panel.getByLabelText("Name")).toHaveAccessibleDescription(
      "Enter a name"
    )
    await expect(panel.getByLabelText("API key")).toHaveAccessibleDescription(
      "Enter the API key"
    )
  },
}

/** A name another instance has, ignoring case, is refused before saving. */
export const AddDuplicateName: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await userEvent.type(panel.getByLabelText("Name"), "Radarr-Main")
    await save(panel)
    await expect(panel.getByLabelText("Name")).toHaveAccessibleDescription(
      "An instance named Radarr-Main already exists"
    )
  },
}

/** While the server saves, Save is disabled and shows a spinner. */
export const AddSaving: Story = {
  parameters: serverWith(http.post(INSTANCES, never)),
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await save(panel)
    await expect(panel.getByRole("button", { name: "Saving" })).toBeDisabled()
  },
}

/** A saved instance closes the panel and shows in the list. */
export const AddSaved: Story = {
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await save(panel)
    await expectToast(context, "sonarr-anime: saved")
    const anime = await card(context, "sonarr-anime")
    await expect(anime.getByText("Never synced")).toBeVisible()
  },
}

/** The server finds a base URL clash: the error shows under Base URL, not in an alert. */
export const SaveClash: Story = {
  parameters: serverWith(http.post(INSTANCES, writeRejected)),
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await save(panel)
    const baseUrl = panel.getByLabelText("Base URL")
    await waitFor(() =>
      expect(baseUrl).toHaveAccessibleDescription(
        "Shares its base URL with sonarr-main"
      )
    )
    await expect(baseUrl).toHaveAttribute("aria-invalid", "true")
    await expect(panel.queryByRole("alert")).toBeNull()
  },
}

/** The save cannot reach the server: the panel stays open with the reason in an alert. */
export const SaveFailed: Story = {
  parameters: serverWith(http.post(INSTANCES, () => HttpResponse.error())),
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await save(panel)
    await expect(await panel.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
    await expect(panel.getByLabelText("Name")).toHaveValue("sonarr-anime")
  },
}

// Edit panel

/** The edit form starts with the saved settings and an empty key that keeps the stored one. */
export const EditPanel: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await expect(panel.getByLabelText("Base URL")).toHaveValue(
      "http://radarr-4k:7878"
    )
    await expect(panel.getByLabelText("API key")).toHaveValue("")
    await expect(panel.getByLabelText("Service")).toBeDisabled()
  },
}

/** The eye button shows the typed key. */
export const ApiKeyShown: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    const key = panel.getByLabelText("API key")
    await userEvent.type(key, "a1b2c3d4e5f6")
    await userEvent.click(panel.getByRole("button", { name: "Show API key" }))
    await expect(key).toHaveAttribute("type", "text")
  },
}

/** Cancel discards the changes: opening the panel again shows the saved name. */
export const EditCanceled: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.type(panel.getByLabelText("Name"), "-old")
    await userEvent.click(panel.getByRole("button", { name: "Cancel" }))
    await closed(context, "dialog")
    const again = await openEdit(context, "radarr-4k")
    await expect(again.getByLabelText("Name")).toHaveValue("radarr-4k")
  },
}

/** A rename keeps the card's sync history under the new name. */
export const EditSaved: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    const name = panel.getByLabelText("Name")
    await userEvent.clear(name)
    await userEvent.type(name, "radarr-uhd")
    await save(panel)
    await expectToast(context, "radarr-uhd: saved")
    const renamed = await card(context, "radarr-uhd")
    await expect(renamed.getByText("Unreachable")).toBeVisible()
  },
}

// YAML instances

/**
 * A YAML instance opens as plain-text rows, starting with its file. It has no connection test:
 * its last sync shows whether the connection works.
 */
export const YamlView: Story = {
  play: async (context) => {
    const panel = await openPanel(context, "View", "sonarr-main")
    await expect(panel.getByText("recyclarr.yml")).toBeVisible()
    await expect(panel.getByText("http://sonarr:8989")).toBeVisible()
    await expect(panel.queryByRole("textbox")).toBeNull()
    await expect(panel.queryByRole("button", { name: "Save" })).toBeNull()
    await expect(
      panel.queryByRole("button", { name: "Test connection" })
    ).toBeNull()
  },
}

/** A YAML instance's delete button explains why it is disabled. */
export const YamlDeleteDisabled: Story = {
  play: async (context) => {
    const button = await page(context).findByRole("button", {
      name: "Delete sonarr-main",
    })
    await expect(button).toHaveAttribute("aria-disabled", "true")
    await userEvent.hover(button)
    await expect(await page(context).findByRole("tooltip")).toHaveTextContent(
      "Remove it from the file to delete it."
    )
  },
}

// Test connection

/** Testing checks only the connection fields. */
export const TestInvalidFields: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await userEvent.type(panel.getByLabelText("Base URL"), "sonarr:8989")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
    await expect(panel.getByLabelText("Base URL")).toHaveAccessibleDescription(
      "Start the URL with http:// or https://"
    )
    await expect(panel.getByLabelText("Name")).not.toHaveAttribute(
      "aria-invalid"
    )
  },
}

/** While the test runs, its button is disabled and shows a spinner. */
export const TestRunning: Story = {
  parameters: serverWith(http.post(TEST_SAVED, never)),
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
    await expect(
      panel.getByRole("button", { name: "Testing connection" })
    ).toBeDisabled()
  },
}

/**
 * A changed base URL with the key left blank tests with the stored key; success is a pop-up with
 * the version.
 */
export const TestSucceeded: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    const baseUrl = panel.getByLabelText("Base URL")
    await userEvent.clear(baseUrl)
    await userEvent.type(baseUrl, "http://radarr-uhd:7878")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
    await expectToast(context, "radarr-4k: connected to Radarr v5.14.0")
  },
}

/** A new instance tests with the typed settings before it is saved. */
export const TestUnsavedSucceeded: Story = {
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
    await expectToast(context, "sonarr-anime: connected to Sonarr v4.0.10")
  },
}

/** The service cannot be reached: an alert in the panel says what to check. */
export const TestFailed: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
    await expect(await panel.findByRole("alert")).toHaveTextContent(
      "Cannot connect to radarr-4k"
    )
  },
}

/** The service refuses the key. */
export const TestKeyRejected: Story = {
  parameters: serverWith(
    http.post(TEST_SAVED, () =>
      problem(502, { failure: "serviceUnauthenticated" })
    )
  ),
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
    await expect(await panel.findByRole("alert")).toHaveTextContent(
      "The server rejected the API key."
    )
  },
}

// Delete

/** The confirmation names the instance. */
export const DeleteConfirm: Story = {
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await expect(
      dialog.getByRole("heading", { name: "Delete radarr-4k?" })
    ).toBeVisible()
  },
}

/** Cancel keeps the instance. */
export const DeleteCanceled: Story = {
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }))
    await closed(context, "alertdialog")
    await card(context, "radarr-4k")
  },
}

/** While the delete runs, the dialog stays and its buttons are disabled. */
export const Deleting: Story = {
  parameters: serverWith(http.delete(INSTANCE, never)),
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
    await expect(
      dialog.getByRole("button", { name: "Deleting" })
    ).toBeDisabled()
  },
}

/** A deleted instance leaves the list. */
export const Deleted: Story = {
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
    await expectToast(context, "radarr-4k: deleted")
    await waitFor(() =>
      expect(
        page(context).queryByText("radarr-4k", {
          selector: "[data-slot=card-title]",
        })
      ).toBeNull()
    )
  },
}

/** The delete cannot reach the server: the dialog stays with the reason. */
export const DeleteFailed: Story = {
  parameters: serverWith(http.delete(INSTANCE, () => HttpResponse.error())),
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
  },
}
