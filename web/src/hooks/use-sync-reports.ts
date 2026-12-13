import { useState } from "react"
import { toast } from "sonner"

import type { SyncProblem } from "@/components/sync-problems-alert"
import { useSyncTracking } from "@/hooks/use-sync-tracking"
import { ALL_INSTANCES, type SyncOutcome } from "@/lib/sync-outcome"

/**
 * Starts syncs and reports how every sync the server runs ends, whatever started it, for a page
 * that shows them (`useSyncTracking` describes how syncs are followed). Instances that synced get
 * a pop-up message; each that did not gets an entry in `problems` for `SyncProblemsAlert`, kept
 * until a later sync of that instance succeeds or the user dismisses the alert. A new Sync all
 * request replaces the entry of one the server refused. State lives in the page that calls it, so
 * each page reports only the syncs that end while it is open.
 */
export function useSyncReports() {
  const [problems, setProblems] = useState<ReadonlyMap<string, SyncProblem>>(
    new Map()
  )
  const { list, start, isBusy } = useSyncTracking(report)

  function report(outcomes: SyncOutcome[]) {
    const synced = outcomes.filter((o) => o.synced).map((o) => o.name)
    if (synced.length === 1) toast.success(`${synced[0]}: synced`)
    if (synced.length > 1) toast.success(`${synced.length} instances synced`)
    setProblems((current) => {
      const next = new Map(current)
      for (const o of outcomes) {
        if (o.synced) next.delete(o.name)
        else next.set(o.name, { reason: o.reason, jobId: o.jobId })
      }
      return next
    })
  }

  /** Syncs `names`, or every instance Sync all covers when absent. */
  function startSync(names?: string[]) {
    if (!names) {
      setProblems((current) => {
        const next = new Map(current)
        next.delete(ALL_INSTANCES)
        return next
      })
    }
    void start(names)
  }

  return {
    list,
    start: startSync,
    isBusy,
    problems,
    dismissProblems: () => setProblems(new Map()),
  }
}
