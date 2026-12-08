import { ApiError } from "@/api/fetch"
import type {
  CreateSyncJobProblemDetails,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
} from "@/api/generated/recyclarr"

import { errorMessage } from "@/lib/instance-display"

/** The subject of a line about a Sync all request rather than one instance. */
export const ALL_INSTANCES = "All instances"

/**
 * How one sync ended for one instance, or for a Sync all request the server refused. `jobId` is
 * the sync whose results tell more; a sync the server refused to start has none.
 */
export type SyncOutcome =
  | { name: string; synced: true }
  | { name: string; synced: false; reason: string; jobId?: string }

/**
 * How an instance's sync ended, in a word or two; the sync results the line links to say why.
 */
const OUTCOMES: Record<
  Exclude<SyncInstanceResultsResponse["status"], "succeeded">,
  string
> = {
  failed: "Failed",
  partial: "Partly synced",
}

/**
 * The outcome of each instance a finished sync included. `names` are the instances the page saw
 * in the sync; an instance absent from the results never finished.
 */
export function finishedOutcomes(
  names: Iterable<string>,
  results: SyncJobResultsResponse
): SyncOutcome[] {
  const byName = new Map(
    results.instances.map((r) => [r.name.toLowerCase(), r] as const)
  )
  const missing = [...names].filter((n) => !byName.has(n.toLowerCase()))
  const jobId = results.id
  return [
    ...results.instances.map((r): SyncOutcome =>
      r.status === "succeeded"
        ? { name: r.name, synced: true }
        : { name: r.name, synced: false, reason: OUTCOMES[r.status], jobId }
    ),
    ...missing.map((name): SyncOutcome => ({
      name,
      synced: false,
      jobId,
      reason: "Did not finish",
    })),
  ]
}

/**
 * One line per instance when the results of the finished sync `jobId` cannot be read; its page
 * may still read them later.
 */
export const unreadableOutcomes = (
  jobId: string,
  names: Iterable<string>,
  error: unknown
): SyncOutcome[] =>
  [...names].map((name) => ({
    name,
    synced: false,
    reason: `Cannot read the sync results. ${errorMessage(error)}`,
    jobId,
  }))

/**
 * Why the server refused to start a sync of `names` (all instances when absent): the errors of
 * each instance left out of syncs, an instance the server no longer has, or the request error.
 */
export function rejectedOutcomes(
  names: string[] | undefined,
  error: unknown
): SyncOutcome[] {
  const problem =
    error instanceof ApiError
      ? (error.problem as CreateSyncJobProblemDetails | undefined)
      : undefined
  const invalid = problem?.invalidInstances ?? []
  const unknown = problem?.unknownInstances ?? []
  if (invalid.length > 0 || unknown.length > 0) {
    return [
      ...invalid.map((i) => ({
        name: i.name,
        synced: false as const,
        reason: `Fix its configuration first: ${i.errors.map((e) => e.detail).join(" ")}`,
      })),
      ...unknown.map((name) => ({
        name,
        synced: false as const,
        reason: "The server no longer has this instance. Reload the page.",
      })),
    ]
  }
  const reason = errorMessage(error)
  return (names ?? [ALL_INSTANCES]).map((name) => ({
    name,
    synced: false,
    reason,
  }))
}
