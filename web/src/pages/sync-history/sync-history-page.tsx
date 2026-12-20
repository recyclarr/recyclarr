import { Link } from "@tanstack/react-router"

import { cn } from "cn"

import {
  useSyncGetSchedule,
  useSyncListJobs,
  type SyncJobSummaryResponse,
} from "@/api/generated/recyclarr"
import { LabelTag, PREVIEW_LABEL } from "@/components/label-tag"
import { ListRowLink, ROW_SURFACE, RowList } from "@/components/list-row"
import { MessageAlert } from "@/components/message-alert"
import { OutcomeIcon } from "@/components/outcome-icon"
import { PageHeader, type PageFact } from "@/components/page-header"
import { SyncResultBadge } from "@/components/sync-result-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/instance-display"
import { isJobActive, POLL_IDLE_MS, POLL_SYNCING_MS } from "@/lib/sync-polling"
import { nextSyncFact } from "@/lib/sync-schedule"

import { syncDays, type SyncDay, type SyncRow } from "./sync-history-model"

/** How many syncs the server keeps; left out when the list cannot load. */
function countFact(
  jobs: SyncJobSummaryResponse[] | undefined,
  failed: boolean
): PageFact[] {
  if (failed) return []
  if (!jobs) return [{ loading: true }]
  return [{ text: jobs.length === 1 ? "1 sync" : `${jobs.length} syncs` }]
}

function SyncRowLink(props: { row: SyncRow }) {
  const { row } = props
  return (
    <ListRowLink
      to="/syncs/$jobId"
      params={{ jobId: row.id }}
      name={row.time}
      status={
        <>
          {row.kind && <SyncResultBadge kind={row.kind} />}
          <OutcomeIcon outcomes={row.outcomes} />
          {row.preview && <LabelTag label={PREVIEW_LABEL} />}
        </>
      }
      line={row.line}
    />
  )
}

function Day(props: { day: SyncDay }) {
  const { heading, rows } = props.day
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-lg font-semibold">{heading}</h2>
      <RowList label={heading}>
        {rows.map((row) => (
          <li key={row.id}>
            <SyncRowLink row={row} />
          </li>
        ))}
      </RowList>
    </section>
  )
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy>
      <Skeleton className="h-6 w-24" aria-hidden />
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className={cn(ROW_SURFACE, "flex flex-col gap-1 p-4")}
          aria-hidden
        >
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-44" />
        </div>
      ))}
    </div>
  )
}

function NoSyncs() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No syncs yet</CardTitle>
        <CardDescription>
          Every sync shows here, whether the schedule, the web UI, or the CLI
          started it.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild>
          <Link to="/overview">Go to Overview</Link>
        </Button>
      </CardFooter>
    </Card>
  )
}

/**
 * Every sync the server keeps, newest first under day headings, whatever started it. Each row
 * shows when the sync was requested, its result, a Preview tag for a preview sync, what started
 * it, and how many instances it includes; it opens the sync's results. How many syncs the server
 * keeps and the next scheduled sync sit under the title. A fact that cannot load is left out, and
 * an alert at the top says why and offers Try again. The list reloads every second while a sync
 * waits or runs, otherwise every 5 seconds, and not while the browser tab is hidden.
 */
export function SyncHistoryPage() {
  const list = useSyncListJobs(undefined, {
    query: {
      refetchInterval: (query) =>
        query.state.data?.jobs.some(isJobActive)
          ? POLL_SYNCING_MS
          : POLL_IDLE_MS,
    },
  })
  const schedule = useSyncGetSchedule()
  const jobs = list.data?.jobs
  const failed = [
    { name: "sync history", query: list },
    { name: "the schedule", query: schedule },
  ].filter((f) => f.query.isError)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Sync history"
        facts={[
          ...countFact(jobs, list.isError),
          ...nextSyncFact(schedule.data, schedule.isError),
        ]}
      />
      {failed.length > 0 && (
        // One alert for every request that failed: they usually fail for the same reason
        <MessageAlert
          title={`Cannot load ${failed.map((f) => f.name).join(" and ")}`}
          messages={[errorMessage(failed[0].query.error)]}
          retrying={failed.some((f) => f.query.isFetching)}
          onRetry={() => failed.forEach((f) => void f.query.refetch())}
        />
      )}
      {list.isPending && <Loading />}
      {jobs?.length === 0 && <NoSyncs />}
      {jobs && jobs.length > 0 && (
        <div className="flex flex-col gap-6">
          {syncDays(jobs).map((day) => (
            <Day key={day.heading} day={day} />
          ))}
        </div>
      )}
    </div>
  )
}
