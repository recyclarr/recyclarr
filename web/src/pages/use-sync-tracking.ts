import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import {
  getInstancesListQueryKey,
  instancesList,
  syncCreateJob,
  syncGetResults,
  type InstanceResponse,
  type ListInstancesResponse,
} from "@/api/generated/recyclarr"

import { isNotSyncing, isSyncing } from "./instance-display"
import {
  finishedOutcomes,
  rejectedOutcomes,
  unreadableOutcomes,
  type SyncOutcome,
} from "./sync-outcome"

const POLL_IDLE_MS = 5000
const POLL_SYNCING_MS = 1000

/**
 * A sync job the page follows until it ends. `names` grows as list responses show instances in
 * the job. `startedAt` is set while a sync this page started may not show in the list yet: a list
 * request sent before then cannot know the job.
 */
type WatchedJob = {
  names: Set<string>
  startedAt?: number
  starting?: string[]
}

/**
 * Follows every sync job the server runs, whatever started it, through the instance list: it
 * reloads the list every 5 seconds, every second while a sync is active, and not while the browser
 * tab is hidden or after the page unmounts. A job that leaves every instance's `activeSync` has
 * ended; its results are read once and passed to `report` as one outcome per instance. A job the
 * server skipped never shows in the list, so it reports nothing. `start` begins a sync of `names`,
 * or of every instance when absent; the instances show busy at once, and a refused start reports
 * the reason.
 *
 * Replacing the poll with server push only changes when the list reloads; the job tracking stays.
 */
export function useSyncTracking(report: (outcomes: SyncOutcome[]) => void) {
  const watched = useRef(new Map<string, WatchedJob>())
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

  async function reportFinished(jobId: string, names: Set<string>) {
    try {
      reportRef.current(finishedOutcomes(names, await syncGetResults(jobId)))
    } catch (error) {
      reportRef.current(unreadableOutcomes(names, error))
    }
  }

  function observe(list: ListInstancesResponse, requestedAt: number) {
    const active = new Set<string>()
    for (const instance of list.instances) {
      const jobId = instance.activeSync?.jobId
      if (!jobId) continue
      active.add(jobId)
      const job = watched.current.get(jobId) ?? { names: new Set() }
      job.names.add(instance.name)
      watched.current.set(jobId, job)
    }
    for (const [jobId, job] of watched.current) {
      if (job.startedAt !== undefined && requestedAt < job.startedAt) continue
      if (job.starting) stopStarting(job.starting)
      job.startedAt = undefined
      job.starting = undefined
      if (active.has(jobId)) continue
      watched.current.delete(jobId)
      void reportFinished(jobId, job.names)
    }
  }

  const list = useQuery({
    queryKey: getInstancesListQueryKey(),
    queryFn: async ({ signal }) => {
      const requestedAt = Date.now()
      const data = await instancesList({ signal })
      observe(data, requestedAt)
      return data
    },
    refetchInterval: (query) =>
      watched.current.size > 0 || query.state.data?.instances.some(isSyncing)
        ? POLL_SYNCING_MS
        : POLL_IDLE_MS,
  })

  async function start(names?: string[]) {
    const instances = list.data?.instances ?? []
    const busy =
      names ?? instances.filter((i) => !isNotSyncing(i)).map((i) => i.name)
    setStarting((current) => new Set([...current, ...busy]))
    try {
      const job = await syncCreateJob({ instances: names })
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
