// Sample data, fake API answers, and play helpers shared by the Instances stories

import type { StoryContext } from "@storybook/react-vite"
import { delay, HttpResponse, type HttpHandler } from "msw"
import { expect, userEvent, waitFor, within } from "storybook/test"

import type {
  InstanceResponse,
  LastSyncResponse,
  SupportedServices,
} from "@/api/generated/recyclarr"

export const INSTANCES = "/api/v1/instances"
export const INSTANCE = "/api/v1/instances/:name"
export const TEST_UNSAVED = "/api/v1/instances/test"
export const TEST_SAVED = "/api/v1/instances/:name/test"

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString()

/** The sync job of every sample instance's last sync. */
export const LAST_JOB_ID = "5e2d8a41-7c3b-4f60-9e1d-2a8b6c4f0d73"

const succeeded = (serviceVersion: string): LastSyncResponse => ({
  jobId: LAST_JOB_ID,
  finishedAt: minutesAgo(5),
  status: "succeeded",
  serviceVersion,
})

/** A sync five minutes ago that finished, but did not apply some changes. */
export const partial = (serviceVersion: string): LastSyncResponse => ({
  ...succeeded(serviceVersion),
  status: "partial",
})

export const failed = (
  failure: LastSyncResponse["failure"]
): LastSyncResponse => ({
  jobId: LAST_JOB_ID,
  finishedAt: minutesAgo(2 * 24 * 60),
  status: "failed",
  failure,
})

export const SONARR_MAIN: InstanceResponse = {
  name: "sonarr-main",
  service: "sonarr",
  source: "yaml",
  baseUrl: "http://sonarr:8989",
  file: "recyclarr.yml",
  enabled: true,
  status: "valid",
  errors: [],
  lastSync: succeeded("4.0.10"),
}

export const RADARR_MAIN: InstanceResponse = {
  name: "radarr-main",
  service: "radarr",
  source: "yaml",
  baseUrl: "http://radarr:7878",
  file: "configs/radarr.yml",
  enabled: true,
  status: "valid",
  errors: [],
  lastSync: succeeded("5.14.0"),
}

export const RADARR_4K: InstanceResponse = {
  name: "radarr-4k",
  service: "radarr",
  source: "api",
  baseUrl: "http://radarr-4k:7878",
  enabled: true,
  status: "valid",
  errors: [],
  lastSync: failed("serviceUnavailable"),
}

export const SAMPLE_INSTANCES = [SONARR_MAIN, RADARR_MAIN, RADARR_4K]

/** A YAML instance missing its required settings, so syncs leave it out. */
export const SONARR_ANIME_INVALID: InstanceResponse = {
  name: "sonarr-anime",
  service: "sonarr",
  source: "yaml",
  baseUrl: null,
  file: "configs/anime.yml",
  enabled: true,
  status: "leftOut",
  errors: [
    {
      field: "baseUrl",
      code: "valueRequired",
      detail: "base_url must be set",
      links: [],
    },
    {
      field: "apiKey",
      code: "valueRequired",
      detail: "api_key must be set",
      links: [],
    },
  ],
}

/** radarr-4k turned off in the UI: scheduled syncs and Sync all skip it. */
export const RADARR_4K_DISABLED: InstanceResponse = {
  ...RADARR_4K,
  enabled: false,
}

/** radarr-main with `enabled: false` in its file. */
export const RADARR_MAIN_DISABLED: InstanceResponse = {
  ...RADARR_MAIN,
  enabled: false,
}

export const BASE_URL_CLASH = {
  field: "baseUrl",
  code: "baseUrlShared",
  detail: "Shares its base URL with radarr-main",
  links: [],
  data: { instances: ["radarr-main"] },
}

/** radarr-4k after an upgrade added a check it fails: left out of syncs until fixed. */
export const RADARR_4K_INVALID: InstanceResponse = {
  ...RADARR_4K,
  status: "leftOut",
  errors: [BASE_URL_CLASH],
  lastSync: null,
}

/** sonarr-main after a YAML edit that failed its checks: syncs keep the last working settings. */
export const SONARR_MAIN_REJECTED: InstanceResponse = {
  ...SONARR_MAIN,
  status: "changeRejected",
  errors: [BASE_URL_CLASH],
}

export const RENAMED_GUIDE = {
  title: "v8.0 upgrade guide",
  url: "https://recyclarr.dev/guide/upgrade-guide/v8.0/#assign-scores-to",
}

/** An included file uses a renamed setting, so the instance cannot load. */
export const RENAMED_IN_INCLUDE = {
  code: "invalidInstanceConfig",
  detail:
    "Failed to parse include file: configs/includes/radarr-scores.yml: The `quality_profiles` element under `custom_formats` has been renamed to `assign_scores_to`.",
  links: [RENAMED_GUIDE],
}

/** A YAML instance whose included file uses a renamed setting: left out of syncs until fixed. */
export const RADARR_MAIN_RENAMED: InstanceResponse = {
  ...RADARR_MAIN,
  status: "leftOut",
  errors: [RENAMED_IN_INCLUDE],
  lastSync: null,
}

/** The general problem of a sync request that names an instance left out of syncs. */
export const LEFT_OUT_PROBLEM = {
  field: "instances",
  code: "instanceLeftOut",
  detail:
    "Instance radarr-main is left out of syncs until its errors are fixed.",
  links: [],
  data: { instance: "radarr-main" },
}

export function problem(status: number, body: object) {
  return HttpResponse.json(
    { status, ...body },
    { status, headers: { "Content-Type": "application/problem+json" } }
  )
}

/** The server refuses a write because the base URL is already in use. */
export const writeRejected = () =>
  problem(409, {
    title: "Conflict",
    problems: [
      {
        field: "baseUrl",
        code: "baseUrlShared",
        detail: "Shares its base URL with sonarr-main",
        links: [],
        data: { instances: ["sonarr-main"] },
      },
    ],
  })

/**
 * A `beforeEach` that makes `handlers` answer API requests. Handlers added later answer first, so
 * a story's handlers override its meta's.
 */
export const answering =
  (...handlers: HttpHandler[]) =>
  ({ msw }: StoryContext) => {
    msw.use(...handlers)
  }

/** A request that never gets an answer, to show a running state. */
export const never = async () => {
  await delay("infinite")
}

// The base URL the sample connection test cannot reach, as radarr-4k's last sync could not
const UNREACHABLE_URL = "http://radarr-4k:7878"
export const SAMPLE_VERSIONS = { sonarr: "4.0.10", radarr: "5.14.0" }

/** A connection test answer: unreachable for `UNREACHABLE_URL`, otherwise the sample version. */
export function connectionResult(
  service: SupportedServices,
  baseUrl?: string | null
) {
  if (baseUrl?.replace(/\/+$/, "") === UNREACHABLE_URL) {
    return problem(502, { failure: "serviceUnavailable" })
  }
  return HttpResponse.json({ version: SAMPLE_VERSIONS[service] })
}

/** The part of a play function's context that these helpers use. */
export type PlayContext = { canvasElement: HTMLElement }

/** Queries over the whole document: panels, dialogs, and pop-ups render outside the story root. */
export function body(canvasElement: HTMLElement) {
  return within(canvasElement.ownerDocument.body)
}

/** Waits until `element` is visible: panels, dialogs, and pop-ups fade in. */
export async function shown(element: Promise<HTMLElement>) {
  const found = await element
  await waitFor(() => expect(found).toBeVisible())
  return found
}

export type Queries = ReturnType<typeof within>

/** Fills the open add panel with a valid new instance, sonarr-anime. */
export async function fillNewInstance(panel: Queries, page: Queries) {
  await userEvent.type(panel.getByLabelText("Name"), "sonarr-anime")
  await userEvent.click(panel.getByLabelText("Service"))
  await userEvent.click(await page.findByRole("option", { name: "Sonarr" }))
  await userEvent.type(
    panel.getByLabelText("Base URL"),
    "http://sonarr-anime:8989"
  )
  await userEvent.type(panel.getByLabelText("API key"), "a1b2c3d4e5f6")
}
