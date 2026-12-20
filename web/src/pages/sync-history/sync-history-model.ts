import type {
  OutcomeCountsResponse,
  SyncJobSummaryResponse,
} from "@/api/generated/recyclarr"
import type { SyncResultKind } from "@/components/sync-result-badge"
import { addOutcomes, NO_OUTCOMES } from "@/lib/outcome-severity"
import { timeOfDay } from "@/lib/sync-schedule"

/** One sync as its row shows it. */
export type SyncRow = {
  id: string
  /** When the sync was requested, as a time of day. */
  time: string
  /** Absent for a status this version of the web UI does not know. */
  kind?: SyncResultKind
  /** The outcomes of every instance together; absent until the sync has a result. */
  outcomes?: OutcomeCountsResponse
  preview: boolean
  /** What started the sync and how many instances it includes: "Manual · 2 instances". */
  line: string
}

/** The syncs of one day, under a heading such as "Today". */
export type SyncDay = { heading: string; rows: SyncRow[] }

// What the badge shows before a sync has a result, and for a skipped one that never gets one
const WITHOUT_RESULT: Record<string, SyncResultKind> = {
  Pending: "waiting",
  Running: "syncing",
  Skipped: "skipped",
}

const instanceCount = (n: number) => (n === 1 ? "1 instance" : `${n} instances`)

function row(job: SyncJobSummaryResponse): SyncRow {
  return {
    id: job.id,
    time: timeOfDay(job.createdAt),
    kind: job.result ?? WITHOUT_RESULT[job.status],
    // Until a sync finishes, its results page has no details for the icon to lead to
    outcomes: job.result
      ? job.instanceResults.reduce(
          (n, i) => addOutcomes(n, i.outcomeCounts),
          NO_OUTCOMES
        )
      : undefined,
    preview: job.preview,
    line: `${job.trigger} · ${instanceCount(job.instanceResults.length)}`,
  }
}

/** "Today", "Yesterday", or the date, such as "Mon 14 Dec", with the year when not this year. */
export function dayHeading(date: Date, now = new Date()) {
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === now.toDateString()) return "Today"
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday"
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year:
      date.getFullYear() === now.getFullYear()
        ? undefined
        : ("numeric" as const),
  })
}

/**
 * The syncs newest first, grouped by the day they were requested in the browser's time zone. The
 * server lists them oldest first, so this reverses its order and never sorts by anything else.
 */
export function syncDays(
  jobs: SyncJobSummaryResponse[],
  now = new Date()
): SyncDay[] {
  const days: SyncDay[] = []
  for (const job of jobs.toReversed()) {
    const heading = dayHeading(new Date(job.createdAt), now)
    const day = days.at(-1)
    if (day?.heading === heading) day.rows.push(row(job))
    else days.push({ heading, rows: [row(job)] })
  }
  return days
}
