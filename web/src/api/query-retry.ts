import { POLL_IDLE_MS, POLL_SYNCING_MS } from "@/lib/sync-polling"

import { ApiError } from "./fetch"
import { providerDataProblem } from "./provider-data"

/**
 * Whether a failed query is worth asking again. A 4xx answer will not change on its own: a 401
 * must reach the session handler at once, not after seconds of retries. Server errors and an
 * unreachable server get up to three more attempts. A server without provider data gets it on its
 * own, so a query waits for that however long it takes; meanwhile the query stays pending, with
 * the server's answer as its `failureReason`.
 */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  if (providerDataProblem(error)) return true
  if (error instanceof ApiError && error.status < 500) return false
  return failureCount < 3
}

/** How long a failed query waits before it asks again. */
export function queryRetryDelay(failureCount: number, error: unknown) {
  switch (providerDataProblem(error)) {
    case "loading":
      return POLL_SYNCING_MS
    case "unavailable":
      return POLL_IDLE_MS
    default:
      return Math.min(1000 * 2 ** failureCount, 30_000)
  }
}
