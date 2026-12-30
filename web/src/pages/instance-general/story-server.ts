// The fake server of the General and Add instance stories: it accepts every write and answers
// connection tests. `fillNewInstance` fills the form it receives.

import { http, HttpResponse, type HttpHandler } from "msw"
import { userEvent, type within } from "storybook/test"

import type {
  CreateInstanceRequest,
  InstanceResponse,
  SupportedServices,
  TestInstanceRequest,
  TestSavedInstanceRequest,
  UpdateInstanceRequest,
} from "@/api/generated/recyclarr"
import { RADARR_4K, SAMPLE_VERSIONS } from "@/lib/sample-instances"
import {
  INSTANCE,
  INSTANCES,
  problem,
  TEST_SAVED,
  TEST_UNSAVED,
} from "@/lib/story-api"
import { fill } from "@/lib/story-queries"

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

// The base URL the sample connection test cannot reach, as radarr-4k's last sync could not
const UNREACHABLE_URL = "http://radarr-4k:7878"

/** A connection test answer: unreachable for `UNREACHABLE_URL`, otherwise the sample version. */
function connectionResult(service: SupportedServices, baseUrl?: string | null) {
  if (baseUrl?.replace(/\/+$/, "") === UNREACHABLE_URL) {
    return problem(502, { failure: "serviceUnavailable" })
  }
  return HttpResponse.json({ version: SAMPLE_VERSIONS[service] })
}

type Queries = ReturnType<typeof within>

/** Fills the Add page's `form` with a valid new instance, sonarr-anime. */
export async function fillNewInstance(form: Queries, page: Queries) {
  await fill(form.getByLabelText("Name"), "sonarr-anime")
  await userEvent.click(form.getByLabelText("Service"))
  await userEvent.click(await page.findByRole("option", { name: "Sonarr" }))
  await fill(form.getByLabelText("Base URL"), "http://sonarr-anime:8989")
  await fill(form.getByLabelText("API key"), "a1b2c3d4e5f6")
}

export const server: HttpHandler[] = [
  http.post(INSTANCES, async ({ request }) => {
    const { name, service, baseUrl, enabled } =
      (await request.json()) as CreateInstanceRequest &
        Pick<InstanceResponse, "service">
    const created: InstanceResponse = {
      name,
      service,
      baseUrl,
      enabled: enabled ?? true,
      source: "api",
      status: "valid",
      errors: [],
    }
    return HttpResponse.json(created, {
      status: 201,
      headers: { Location: `${INSTANCES}/${name}` },
    })
  }),
  http.patch(INSTANCE, async ({ request }) => {
    const { name, baseUrl, enabled } =
      (await request.json()) as UpdateInstanceRequest
    const changed: InstanceResponse = {
      ...RADARR_4K,
      name: name ?? RADARR_4K.name,
      baseUrl: baseUrl ?? RADARR_4K.baseUrl,
      enabled: enabled ?? RADARR_4K.enabled,
    }
    return HttpResponse.json(changed)
  }),
  http.delete(INSTANCE, () => new HttpResponse(null, { status: 204 })),
  http.post(TEST_UNSAVED, async ({ request }) => {
    const sent = (await request.json()) as TestInstanceRequest
    return connectionResult(sent.service ?? "sonarr", sent.baseUrl)
  }),
  http.post(TEST_SAVED, async ({ request }) => {
    const sent = (await request.json()) as TestSavedInstanceRequest
    return connectionResult("radarr", sent.baseUrl ?? RADARR_4K.baseUrl)
  }),
]
