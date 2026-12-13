import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import {
  getSyncGetJobQueryOptions,
  getSyncGetResultsQueryOptions,
  useSyncCreateJob,
  type InstanceResponse,
  type ListInstancesResponse,
} from "@/api/generated/recyclarr"
import { useInstanceList } from "@/api/use-instance-list"
import { isSkippedBySyncAll, isSyncing } from "@/lib/instance-display"

import {
  finishedOutcomes,
  rejectedOutcomes,
  unreadableOutcomes,
  type SyncOutcome,
} from "@/lib/sync-outcome"

const ACTIVE_JOB_STATUSES = new Set(["Pending", "Running"])

/**
 * A sync job the page follows until it ends. `names` grows as list responses show instances in
 * the job. `startedAt` is set while a sync this page started may not show in the list yet: a list
 * request sent before then cannot know the job. `checking` is set while the job's own status is
 * read.
 */
type WatchedJob = {
  names: Set<string>
  startedAt?: number
  starting?: string[]
  checking?: boolean
}

/**
 * Follows every sync job the server runs, whatever started it, through the instance list, which
 * reloads as `useInstanceList` describes and stops after the page unmounts; while the page follows
 * a job, it reloads every second. Each ended job's results are read once and passed to
 * `report` as one outcome per instance. A job has ended when an instance's last sync names it, or
 * when its own status says so after it left every instance's active sync (an instance lists only
 * its oldest active job, so a waiting job can hide behind an older one). A job that starts and
 * ends between two reloads shows only as a new last sync, which counts too. A job the server
 * skipped never shows in the list, so it reports nothing. `start` begins a sync of `names`, or of
 * every instance when absent; the instances show busy at once, and a refused start reports the
 * reason.
 */
export function useSyncTracking(report: (outcomes: SyncOutcome[]) => void) {
  const queryClient = useQueryClient()
  const createJob = useSyncCreateJob()
  const watched = useRef(new Map<string, WatchedJob>())
  const reported = useRef(new Set<string>())
  // Every last sync job seen; undefined until the first list, whose last syncs are history
  const knownLastSyncs = useRef<Set<string> | undefined>(undefined)
  const [starting, setStarting] = useState<ReadonlySet<string>>(new Set())
  const reportRef = useRef(report)
  useEffect(() => {
    reportRef.current = report
  })

  function stopStarting(names: string[]) {
    setStarting((current) => {
      const next = new Set(current)
      for (const name of names) next.delete(name)
      return next
    })
  }

  // Reads through the query cache, so a 401 reaches the session handling like any other call
  async function reportFinished(jobId: string, names: Set<string>) {
    watched.current.delete(jobId)
    if (reported.current.has(jobId)) return
    reported.current.add(jobId)
    try {
      const results = await queryClient.fetchQuery(
        getSyncGetResultsQueryOptions(jobId)
      )
      reportRef.current(finishedOutcomes(names, results))
    } catch (error) {
      reportRef.current(unreadableOutcomes(jobId, names, error))
    }
  }

  /** Reports the job when its own status says it ended; a job still waiting stays watched. */
  async function checkEnded(jobId: string, job: WatchedJob) {
    job.checking = true
    try {
      const status = await queryClient.fetchQuery(
        getSyncGetJobQueryOptions(jobId)
      )
      if (ACTIVE_JOB_STATUSES.has(status.status)) return
    } catch {
      // Unreadable status: the results read below reports why
    } finally {
      job.checking = false
    }
    await reportFinished(jobId, job.names)
  }

  function observe(list: ListInstancesResponse, requestedAt: number) {
    const active = new Set<string>()
    for (const instance of list.instances) {
      const jobId = instance.activeSync?.jobId
      if (!jobId || reported.current.has(jobId)) continue
      active.add(jobId)
      const job = watched.current.get(jobId) ?? { names: new Set() }
      job.names.add(instance.name)
      watched.current.set(jobId, job)
    }

    const lastSyncs = new Map<string, string[]>()
    for (const instance of list.instances) {
      const jobId = instance.lastSync?.jobId
      if (jobId)
        lastSyncs.set(jobId, [...(lastSyncs.get(jobId) ?? []), instance.name])
    }

    for (const [jobId, job] of watched.current) {
      if (job.startedAt !== undefined && requestedAt < job.startedAt) continue
      if (job.starting) stopStarting(job.starting)
      job.startedAt = undefined
      job.starting = undefined
      if (lastSyncs.has(jobId)) void reportFinished(jobId, job.names)
      else if (!active.has(jobId) && !job.checking) void checkEnded(jobId, job)
    }

    // Jobs that started and ended between two lists, unseen as active
    const known = knownLastSyncs.current
    if (known) {
      for (const [jobId, names] of lastSyncs) {
        if (known.has(jobId) || watched.current.has(jobId)) continue
        void reportFinished(jobId, new Set(names))
      }
    }
    knownLastSyncs.current = new Set([...(known ?? []), ...lastSyncs.keys()])
  }

  const list = useInstanceList({
    onList: observe,
    watching: () => watched.current.size > 0,
  })

  async function start(names?: string[]) {
    const instances = list.data?.instances ?? []
    // Sync all covers what the server selects for a request without names
    const busy =
      names ??
      instances.filter((i) => !isSkippedBySyncAll(i)).map((i) => i.name)
    setStarting((current) => new Set([...current, ...busy]))
    try {
      const job = await createJob.mutateAsync({ data: { instances: names } })
      watched.current.set(job.id, {
        names: new Set(busy),
        startedAt: Date.now(),
        starting: busy,
      })
      void list.refetch()
    } catch (error) {
      stopStarting(busy)
      reportRef.current(rejectedOutcomes(names, error))
    }
  }

  const isBusy = (instance: InstanceResponse) =>
    isSyncing(instance) || starting.has(instance.name)

  return { list, start, isBusy }
}
