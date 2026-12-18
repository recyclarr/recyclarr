import { ApiError } from "@/api/fetch"
import type {
  CreateSyncJobProblemDetails,
  DocumentationLinkResponse,
  PipelineStatus,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
} from "@/api/generated/recyclarr"

import {
  errorMessage,
  FAILURE_REASONS,
  faultReason,
} from "@/lib/instance-display"
import { RESOURCE_TYPES, type ResourceTypeKey } from "@/lib/resource-types"

/** The subject of a line about a Sync all request rather than one instance. */
export const ALL_INSTANCES = "All instances"

/**
 * How one sync ended for one instance, or for a Sync all request the server refused. `jobId` is
 * the sync whose results tell more; a sync the server refused to start has none. `docs` are
 * documentation pages about the reason.
 */
export type SyncOutcome =
  | { name: string; synced: true }
  | {
      name: string
      synced: false
      reason: string
      jobId?: string
      docs?: DocumentationLinkResponse[]
    }

/** The words for a result with no more specific reason. */
const OUTCOMES: Record<
  Exclude<SyncInstanceResultsResponse["status"], "succeeded">,
  string
> = {
  failed: "Failed.",
  partial: "Partly synced.",
}

const PART_RESULTS: Partial<Record<PipelineStatus, string>> = {
  failed: "failed",
  partial: "partly synced",
}

/**
 * The resource types that failed or partly synced, such as "Custom Formats failed". Skipped
 * ones are left out: the failure that stopped them is already listed, and the sync results say
 * which it stopped.
 */
function partsNotSynced(result: SyncInstanceResultsResponse) {
  const keys = Object.keys(RESOURCE_TYPES) as ResourceTypeKey[]
  const parts = keys.flatMap((key) => {
    const status: PipelineStatus | undefined = result.pipelines[key]?.status
    const word = status && PART_RESULTS[status]
    return word ? [`${RESOURCE_TYPES[key]} ${word}`] : []
  })
  return parts.length > 0 ? `${parts.join("; ")}.` : undefined
}

/**
 * Why an instance did not fully sync, in one line, first match wins: Sonarr or Radarr could not
 * be used, an unexpected error, a settings problem that stopped every part, or the parts that
 * did not sync. The sync results the line links to tell the rest.
 */
function reasonOf(
  result: SyncInstanceResultsResponse,
  status: keyof typeof OUTCOMES
) {
  if (result.failure) return FAILURE_REASONS[result.failure]
  if (result.fault) return faultReason(result.fault)
  const blocking = result.planningOutcomes?.find((o) => o.blocking)
  if (blocking) return blocking.message
  return partsNotSynced(result) ?? OUTCOMES[status]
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
        : { name: r.name, synced: false, reason: reasonOf(r, r.status), jobId }
    ),
    ...missing.map((name): SyncOutcome => ({
      name,
      synced: false,
      jobId,
      reason: "Did not finish.",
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
        docs: distinctLinks(i.errors.flatMap((e) => e.links)),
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

/** Each page once, in first-seen order, since several errors may point to the same page. */
function distinctLinks(links: DocumentationLinkResponse[]) {
  return links.filter((l, i) => links.findIndex((x) => x.url === l.url) === i)
}
