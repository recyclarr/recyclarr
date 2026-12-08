import { ApiError, UnexpectedResponseError } from "@/api/fetch"
import type {
  InstanceFailureCategory,
  InstanceResponse,
  LastSyncResponse,
  ServiceFailureProblemDetails,
  SupportedServices,
  SyncFaultResponse,
} from "@/api/generated/recyclarr"

export const SERVICE_NAMES: Record<SupportedServices, string> = {
  sonarr: "Sonarr",
  radarr: "Radarr",
}

/** A sentence for each way a call to Sonarr or Radarr can fail. */
export const FAILURE_REASONS: Record<InstanceFailureCategory, string> = {
  serviceUnavailable: "The server could not be reached.",
  serviceUnauthenticated: "The server rejected the API key.",
  serviceUnauthorized: "The server denied access.",
  serviceRateLimited: "The server is limiting requests. Wait, then try again.",
  serviceRedirected:
    "The server answered with a redirect. Check the base URL and any reverse proxy in front of it.",
  serviceHostRejected:
    "The server rejected the host name. Check its Allowed Hosts setting.",
  serviceIncompatible: "Recyclarr does not support this server's version.",
  syncStateUnavailable: "Recyclarr could not read its stored sync state.",
}

/** The sentence for an unexpected error that stopped a sync, with its server log reference. */
export const faultReason = (fault: SyncFaultResponse) =>
  `An unexpected error stopped the sync. The server log has the details under reference ${fault.reference}.`

/**
 * A plain sentence for a failed API call: the Sonarr or Radarr failure for a 502, the server's
 * error messages for a rejected request, that something in front of the server answered instead,
 * or that the Recyclarr server cannot be reached.
 */
export function errorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return "Cannot reach the Recyclarr server. Check that it runs, then try again."
  }
  if (error instanceof UnexpectedResponseError) {
    return (
      "Something in front of the Recyclarr server, such as a reverse proxy, answered instead " +
      `of it (HTTP ${error.status}). Reload the page, or check the proxy.`
    )
  }
  const failure = (error.problem as ServiceFailureProblemDetails | undefined)
    ?.failure
  if (failure) return FAILURE_REASONS[failure]
  const messages = (error.problem?.problems ?? []).map((p) => p.detail)
  return messages.length > 0
    ? messages.join(" ")
    : "Recyclarr could not complete the request. Try again."
}

/**
 * What syncs do while the instance's latest configuration has errors, or nothing when it has none.
 * The server's two problem statuses differ only in this effect, so the page shows one problem
 * state and this sentence.
 */
export function problemEffect(instance: InstanceResponse) {
  if (instance.status === "valid") return undefined
  return instance.status === "changeRejected"
    ? "Syncing the last working configuration until fixed."
    : "Not syncing until fixed."
}

/** Whether syncs skip the instance: it has errors and no earlier configuration that passed. */
export const isNotSyncing = (instance: InstanceResponse) =>
  instance.status !== "valid" && instance.status !== "changeRejected"

/** Whether Sync all and scheduled syncs skip the instance: it does not sync or is disabled. */
export const isSkippedBySyncAll = (instance: InstanceResponse) =>
  isNotSyncing(instance) || !instance.enabled

/** Whether a sync that includes the instance waits or runs now. */
export const isSyncing = (instance: InstanceResponse) =>
  instance.activeSync != null

/** How bad an instance's state is; each kind has one badge on every page. */
export type StatusKind = "syncing" | "error" | "partial" | "healthy" | "never"

/**
 * The page that explains an instance's status: its last sync's results, or the instance's own
 * panel when the problem is its configuration, which no sync result shows.
 */
export type StatusDetails =
  { page: "syncResults"; jobId: string } | { page: "instance" }

/**
 * An instance's status as pages show it: a badge for how bad it is, and a line that says why
 * (none before the first sync, when the badge says it all). `details` is where pages link the
 * status; an instance that never synced and has no configuration errors has none.
 */
export type InstanceStatus = {
  kind: StatusKind
  line?: string
  details?: StatusDetails
}

/**
 * The status of `instance`. `busy` is whether a sync that includes it waits or runs, which shows
 * as Syncing over every other kind; a page that starts syncs knows this before the server does.
 * Otherwise configuration errors show as Error, then the last sync decides. The line keeps describing
 * the state under Syncing.
 */
export function instanceStatus(
  instance: InstanceResponse,
  busy = isSyncing(instance)
): InstanceStatus {
  const status = settledStatus(instance)
  return busy ? { ...status, kind: "syncing" } : status
}

function settledStatus(instance: InstanceResponse): InstanceStatus {
  const effect = problemEffect(instance)
  if (effect) {
    const count = instance.errors.length
    const errors =
      count === 1 ? "1 configuration error" : `${count} configuration errors`
    return {
      kind: "error",
      line: `${errors}. ${effect}`,
      details: { page: "instance" },
    }
  }
  return lastSyncStatus(instance.lastSync)
}

function lastSyncStatus(lastSync?: LastSyncResponse | null): InstanceStatus {
  if (!lastSync) return { kind: "never" }
  return {
    ...lastSyncKind(lastSync),
    details: { page: "syncResults", jobId: lastSync.jobId },
  }
}

function lastSyncKind(lastSync: LastSyncResponse): InstanceStatus {
  const when = timeAgo(lastSync.finishedAt)
  switch (lastSync.status) {
    case "failed": {
      const reason = lastSync.failure
        ? ` ${FAILURE_REASONS[lastSync.failure]}`
        : ""
      return { kind: "error", line: `Last sync failed ${when}.${reason}` }
    }
    case "partial":
      return {
        kind: "partial",
        line: `Last sync ${when}. Some changes were not applied.`,
      }
    default:
      return { kind: "healthy", line: `Last sync ${when}` }
  }
}

/**
 * Whether the user should look at the instance: it is enabled and its status is Error or Partial.
 * A disabled instance waits until the user is ready, so its problems do not count yet.
 */
export const needsAttention = (
  instance: InstanceResponse,
  status: InstanceStatus
) => instance.enabled && (status.kind === "error" || status.kind === "partial")

const TIME_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.35],
  ["month", 12],
  ["year", Infinity],
]

/** How long ago `iso` was, such as "5 minutes ago". */
export function timeAgo(iso: string, now = Date.now()) {
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })
  let amount = (new Date(iso).getTime() - now) / 1000
  for (const [unit, size] of TIME_STEPS) {
    if (Math.abs(amount) < size) return format.format(Math.round(amount), unit)
    amount /= size
  }
  return format.format(Math.round(amount), "year")
}
