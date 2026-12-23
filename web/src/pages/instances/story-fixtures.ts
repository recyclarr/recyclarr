// Fake server answers and play helpers only the Instances stories use

import { HttpResponse } from "msw"
import { userEvent, within } from "storybook/test"

import type { SupportedServices } from "@/api/generated/recyclarr"
import { SAMPLE_VERSIONS } from "@/lib/sample-instances"
import { problem } from "@/lib/story-api"
import { fill } from "@/lib/story-queries"

/** The general problem of a sync request that names an instance left out of syncs. */
export const LEFT_OUT_PROBLEM = {
  field: "instances",
  code: "instanceLeftOut",
  detail:
    "Instance radarr-main is left out of syncs until its errors are fixed.",
  links: [],
  data: { instance: "radarr-main" },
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

// The base URL the sample connection test cannot reach, as radarr-4k's last sync could not
const UNREACHABLE_URL = "http://radarr-4k:7878"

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

export type Queries = ReturnType<typeof within>

/** Fills the open add panel with a valid new instance, sonarr-anime. */
export async function fillNewInstance(panel: Queries, page: Queries) {
  await fill(panel.getByLabelText("Name"), "sonarr-anime")
  await userEvent.click(panel.getByLabelText("Service"))
  await userEvent.click(await page.findByRole("option", { name: "Sonarr" }))
  await fill(panel.getByLabelText("Base URL"), "http://sonarr-anime:8989")
  await fill(panel.getByLabelText("API key"), "a1b2c3d4e5f6")
}
