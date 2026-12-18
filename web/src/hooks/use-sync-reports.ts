import { useState } from "react"
import { toast } from "sonner"

import type { AlertLine } from "@/components/message-alert"
import { useSyncTracking } from "@/hooks/use-sync-tracking"
import { ALL_INSTANCES, type SyncOutcome } from "@/lib/sync-outcome"

/**
 * Why an instance did not sync, documentation pages about it, and the sync whose results tell
 * more, if it ran.
 */
type SyncProblem = Pick<
  Extract<SyncOutcome, { synced: false }>,
  "reason" | "docs" | "jobId"
>

/**
 * The alert for instances whose latest sync, or refused start, did not sync, titled with their
 * count so no name repeats. Each line gives the one-line reason, which a status badge cannot say;
 * a line for a sync that ran links to its results, with that instance first. A refused Sync all
 * shows as one line for all instances.
 */
function problemsAlert(problems: ReadonlyMap<string, SyncProblem>) {
  const messages = [...problems].map(
    ([name, { reason, docs, jobId }]): AlertLine => ({
      id: name,
      subject: name,
      message: reason,
      docs,
      link: jobId
        ? {
            label: "Details",
            to: "/syncs/$jobId",
            params: { jobId },
            search: { instance: name },
          }
        : undefined,
    })
  )
  const count = messages.filter((m) => m.subject !== ALL_INSTANCES).length
  return {
    title:
      count === 0
        ? "No instances synced"
        : `${count} ${count === 1 ? "instance" : "instances"} did not sync`,
    messages,
  }
}

/**
 * Starts syncs and reports how every sync the server runs ends, whatever started it, for a page
 * that shows them (`useSyncTracking` describes how syncs are followed). Instances that synced get
 * a pop-up message; each that did not gets a line in `problemsAlert`, the props of a
 * `MessageAlert`, kept until a later sync of that instance succeeds or the user dismisses the
 * alert. A new Sync all request replaces the line of one the server refused. State lives in the
 * page that calls it, so each page reports only the syncs that end while it is open.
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
        else
          next.set(o.name, { reason: o.reason, docs: o.docs, jobId: o.jobId })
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
    problemsAlert: {
      ...problemsAlert(problems),
      onDismiss: () => setProblems(new Map()),
    },
  }
}
