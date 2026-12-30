// The fake server of the General and Add instance stories: it accepts every write and answers
// connection tests

import { http, HttpResponse, type HttpHandler } from "msw"

import type {
  CreateInstanceRequest,
  InstanceResponse,
  TestInstanceRequest,
  TestSavedInstanceRequest,
  UpdateInstanceRequest,
} from "@/api/generated/recyclarr"
import { RADARR_4K } from "@/lib/sample-instances"
import { INSTANCE, INSTANCES, TEST_SAVED, TEST_UNSAVED } from "@/lib/story-api"

import { connectionResult } from "../instances/story-fixtures"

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
