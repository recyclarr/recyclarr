import { ApiError } from "@/api/fetch"
import type {
  BlockingPipeline,
  CreateSyncJobProblemDetails,
  PipelineStatus,
  SyncFaultResponse,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
} from "@/api/generated/recyclarr"

import { errorMessage, FAILURE_REASONS } from "@/lib/instance-display"

/** The subject of a line about a Sync all request rather than one instance. */
export const ALL_INSTANCES = "All instances"

/** How one sync ended for one instance, or for a Sync all request the server refused. */
export type SyncOutcome =
  | { name: string; synced: true }
  | { name: string; synced: false; reason: string }

const PARTS = {
  customFormats: "custom formats",
  qualityProfiles: "quality profiles",
  qualitySizes: "quality sizes",
  naming: "media naming",
  mediaManagement: "media management",
} as const

const BLOCKERS: Record<BlockingPipeline, string> = {
  customFormat: PARTS.customFormats,
  qualityProfile: PARTS.qualityProfiles,
  qualitySize: PARTS.qualitySizes,
  mediaNaming: PARTS.naming,
  mediaManagement: PARTS.mediaManagement,
}

type Pipeline = { status: PipelineStatus; blockedBy?: BlockingPipeline | null }

const faultReason = (fault: SyncFaultResponse) =>
  `An unexpected error stopped the sync. The server log has the details under reference ${fault.reference}.`

const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}.`

/** What happened to each part that did not fully sync, such as "Custom formats failed". */
function partsNotSynced(result: SyncInstanceResultsResponse) {
  const keys = Object.keys(PARTS) as (keyof typeof PARTS)[]
  const parts = keys.flatMap((key) => {
    const part = PARTS[key]
    const pipeline: Pipeline | null | undefined = result.pipelines[key]
    switch (pipeline?.status) {
      case "failed":
        return [`${part} failed`]
      case "partial":
        return [`${part} partly synced`]
      case "blocked":
        return [
          pipeline.blockedBy
            ? `${part} did not run because ${BLOCKERS[pipeline.blockedBy]} did not sync`
            : `${part} did not run`,
        ]
      default:
        return []
    }
  })
  return parts.length > 0 ? sentence(parts.join("; ")) : undefined
}

/**
 * Why an instance did not fully sync, first match wins: Sonarr or Radarr could not be used, an
 * unexpected error, a settings problem that stopped every part, or the parts that did not sync.
 */
function reasonOf(result: SyncInstanceResultsResponse) {
  if (result.failure) return FAILURE_REASONS[result.failure]
  if (result.fault) return faultReason(result.fault)
  const blocking = result.planningOutcomes?.filter((o) => o.blocking) ?? []
  if (blocking.length > 0) return blocking.map((o) => o.message).join(" ")
  return partsNotSynced(result) ?? "Some changes were not applied."
}

/**
 * The outcome of each instance a finished sync included. `names` are the instances the page saw
 * in the sync; an instance absent from the results never finished, so it gets the job's fault, or
 * a sentence that the sync stopped early.
 */
export function finishedOutcomes(
  names: Iterable<string>,
  results: SyncJobResultsResponse
): SyncOutcome[] {
  const byName = new Map(
    results.instances.map((r) => [r.name.toLowerCase(), r] as const)
  )
  const missing = [...names].filter((n) => !byName.has(n.toLowerCase()))
  return [
    ...results.instances.map((r): SyncOutcome =>
      r.status === "succeeded"
        ? { name: r.name, synced: true }
        : { name: r.name, synced: false, reason: reasonOf(r) }
    ),
    ...missing.map((name): SyncOutcome => ({
      name,
      synced: false,
      reason: results.fault
        ? faultReason(results.fault)
        : `The sync stopped before ${name} finished.`,
    })),
  ]
}

/** One line per instance when the results of a finished sync cannot be read. */
export const unreadableOutcomes = (
  names: Iterable<string>,
  error: unknown
): SyncOutcome[] =>
  [...names].map((name) => ({
    name,
    synced: false,
    reason: `Cannot read the sync results. ${errorMessage(error)}`,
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
