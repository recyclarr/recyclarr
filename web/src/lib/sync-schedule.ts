import type { SyncScheduleResponse } from "@/api/generated/recyclarr"
import type { PageFact } from "@/components/page-header"

/** The time of day, such as "18:00", in the browser's time zone and format. */
export const timeOfDay = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })

/** A time as "18:00" today, or with its weekday, such as "Tue 18:00", on another day. */
export function clockTime(iso: string, now = new Date()) {
  const date = new Date(iso)
  if (date.toDateString() === now.toDateString()) return timeOfDay(iso)
  return date.toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  })
}

/**
 * The page fact for the next scheduled sync, or that the schedule is off; left out when the
 * schedule cannot load, and a placeholder while it loads.
 */
export function nextSyncFact(
  schedule: SyncScheduleResponse | undefined,
  failed: boolean
): PageFact[] {
  if (failed) return []
  if (!schedule) return [{ loading: true }]
  if (!schedule.enabled || !schedule.nextOccurrence) {
    return [{ text: "sync schedule off" }]
  }
  return [{ text: "next sync", value: clockTime(schedule.nextOccurrence) }]
}
