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
