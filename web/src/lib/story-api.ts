// The fake server every story's mock API is built from: API paths and answers shared by pages

import type { StoryContext } from "@storybook/react-vite"
import { delay, HttpResponse, type HttpHandler } from "msw"

export const SIGN_IN_OPTIONS = "/api/v1/auth/sign-in-options"
export const SESSION = "/api/v1/auth/session"
export const SINGLE_SIGN_ON_START = "/api/v1/auth/oidc/sign-in"
export const SERVER = "/api/v1/server"
export const DIAGNOSTICS = "/api/v1/diagnostics"
export const INSTANCES = "/api/v1/instances"
export const INSTANCE = "/api/v1/instances/:name"
export const CONFIGURATION = "/api/v1/instances/:name/configuration"
export const QUALITY_SIZES =
  "/api/v1/instances/:name/configuration/quality-sizes"
export const TEST_UNSAVED = "/api/v1/instances/test"
export const TEST_SAVED = "/api/v1/instances/:name/test"
export const SYNC_JOBS = "/api/v1/sync/jobs"
export const SYNC_JOB = "/api/v1/sync/jobs/:id"
export const SYNC_RESULTS = "/api/v1/sync/jobs/:id/results"
export const SYNC_SCHEDULE = "/api/v1/sync/schedule"

/** An error answer in the server's Problem Details form. */
export function problem(status: number, body: object, headers?: HeadersInit) {
  return HttpResponse.json(
    { status, ...body },
    {
      status,
      headers: { "Content-Type": "application/problem+json", ...headers },
    }
  )
}

/** The answer to a request that needs provider data while the server still loads it. */
export const providerDataLoading = () =>
  problem(
    503,
    {
      title: "Provider data is still loading",
      detail: "Guides and templates are still loading.",
      problems: [
        {
          code: "providerDataLoading",
          detail: "Guides and templates are still loading.",
          links: [],
        },
      ],
    },
    { "Retry-After": "1" }
  )

/** The answer to a request that needs provider data when the server could not download it. */
export const providerDataUnavailable = () =>
  problem(503, {
    title: "Provider data is unavailable",
    detail:
      "Resource provider trash-guides has no saved data and could not be downloaded.",
    problems: [
      {
        code: "providerDataUnavailable",
        detail:
          "Resource provider trash-guides has no saved data and could not be downloaded.",
        links: [],
        data: { providers: ["trash-guides"] },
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

/** A request that never gets an answer, to show a loading or running state. */
export const never = async () => {
  await delay("infinite")
}
