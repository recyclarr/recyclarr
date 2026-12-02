import { ApiError } from "@/api/fetch"
import type {
  InstanceFailureCategory,
  InstanceResponse,
  LastSyncResponse,
  ServiceFailureProblemDetails,
  SupportedServices,
} from "@/api/generated/recyclarr"

export const SERVICE_NAMES: Record<SupportedServices, string> = {
  sonarr: "Sonarr",
  radarr: "Radarr",
}

const FAILURE_REASONS: Record<InstanceFailureCategory, string> = {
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

/**
 * A plain sentence for a failed API call: the Sonarr or Radarr failure for a 502, the server's
 * error messages for a rejected request, or that the Recyclarr server cannot be reached.
 */
export function errorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return "Cannot reach the Recyclarr server. Check that it runs, then try again."
  }
  const failure = (error.problem as ServiceFailureProblemDetails | undefined)
    ?.failure
  if (failure) return FAILURE_REASONS[failure]
  const messages = Object.values(error.problem?.errors ?? {}).flat()
  return messages.length > 0
    ? messages.join(" ")
    : "Recyclarr could not complete the request. Try again."
}

/**
 * What syncs do while the instance's latest settings have errors, or nothing when they have none.
 * The server's two problem statuses differ only in this effect, so the page shows one problem
 * state and this sentence.
 */
export function problemEffect(instance: InstanceResponse) {
  if (instance.status === "valid") return undefined
  return instance.status === "changeRejected"
    ? "Syncing the last working settings until fixed."
    : "Not syncing until fixed."
}

/** Whether syncs skip the instance: it has errors and no earlier settings that passed. */
export const isNotSyncing = (instance: InstanceResponse) =>
  instance.status !== "valid" && instance.status !== "changeRejected"

// TODO(REC-223 workstream 2): read the generated `activeSync` once the instance API returns it
type WithActiveSync = InstanceResponse & {
  activeSync?: { jobId: string } | null
}

/** Whether a sync that includes the instance waits or runs now. */
export const isSyncing = (instance: InstanceResponse) =>
  (instance as WithActiveSync).activeSync != null

export type Health = { label: string; failed: boolean }

const UNREACHABLE: ReadonlySet<InstanceFailureCategory> = new Set([
  "serviceUnavailable",
  "serviceRedirected",
  "serviceHostRejected",
])

/** The health badge from the last sync; absent before the first sync. */
export function healthOf(
  lastSync?: LastSyncResponse | null
): Health | undefined {
  if (!lastSync) return undefined
  if (lastSync.status !== "failed") return { label: "Healthy", failed: false }
  if (lastSync.failure && UNREACHABLE.has(lastSync.failure)) {
    return { label: "Unreachable", failed: true }
  }
  if (lastSync.failure === "serviceUnauthenticated") {
    return { label: "Key rejected", failed: true }
  }
  return { label: "Sync failed", failed: true }
}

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
