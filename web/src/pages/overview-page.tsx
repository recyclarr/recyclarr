import { Link } from "@tanstack/react-router"
import { ChevronRight, Clock, Server } from "lucide-react"

import { cn } from "cn"

import {
  useDiagnosticsList,
  useSyncGetSchedule,
  type DiagnosticResponse,
  type InstanceResponse,
  type SyncScheduleResponse,
} from "@/api/generated/recyclarr"
import { useInstanceList } from "@/api/use-instance-list"
import { InstanceDisabledBadge } from "@/components/instance-disabled-badge"
import { InstanceStatusBadge } from "@/components/instance-status-badge"
import { LoadFailedAlert } from "@/components/load-failed-alert"
import { PageHeader } from "@/components/page-header"
import { PageStats, type PageStat } from "@/components/page-stats"
import { ProblemListAlert } from "@/components/problem-list-alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  errorMessage,
  instanceStatus,
  needsAttention,
  SERVICE_NAMES,
  timeAgo,
  type InstanceStatus,
  type StatusKind,
} from "@/lib/instance-display"

// Problems first, then running syncs, then the rest
const KIND_ORDER: Record<StatusKind, number> = {
  error: 0,
  partial: 1,
  syncing: 2,
  healthy: 3,
  never: 4,
}

type Row = { instance: InstanceResponse; status: InstanceStatus }

// Disabled instances wait until the user is ready, so they follow every enabled one
function sortedRows(instances: InstanceResponse[]): Row[] {
  return instances
    .map((instance) => ({ instance, status: instanceStatus(instance) }))
    .sort(
      (a, b) =>
        Number(b.instance.enabled) - Number(a.instance.enabled) ||
        KIND_ORDER[a.status.kind] - KIND_ORDER[b.status.kind] ||
        a.instance.name.localeCompare(b.instance.name)
    )
}

/** Names joined as "a", "a and b", or "a, b, and c". */
const listed = (names: string[]) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(names)

/** A time as "18:00" today, or with its weekday, such as "Tue 18:00", on another day. */
function clockTime(iso: string, now = new Date()) {
  const date = new Date(iso)
  const sameDay = date.toDateString() === now.toDateString()
  return date.toLocaleString(undefined, {
    weekday: sameDay ? undefined : "short",
    hour: "numeric",
    minute: "2-digit",
  })
}

/** The next scheduled sync and the last one, or that the schedule is off. */
function nextSyncStat(
  schedule: SyncScheduleResponse | undefined,
  failed: boolean
): PageStat {
  const stat: PageStat = { label: "Next sync", icon: Clock }
  if (failed) return { ...stat, value: "Unknown" }
  if (!schedule) return stat
  if (!schedule.enabled || !schedule.nextOccurrence) {
    return { ...stat, value: "Off", note: "scheduled syncs are turned off" }
  }
  return {
    ...stat,
    value: clockTime(schedule.nextOccurrence),
    note: schedule.previousOccurrence
      ? `last ${timeAgo(schedule.previousOccurrence)}`
      : "none yet",
  }
}

/** How many instances there are and need attention; unknown when the list cannot load. */
function instanceStats(rows: Row[] | undefined, failed: boolean): PageStat[] {
  if (failed || !rows) {
    const value = failed ? "Unknown" : undefined
    return [
      { label: "Instances", value, icon: Server },
      { label: "Need attention", value },
    ]
  }
  const attention = rows.filter((r) =>
    needsAttention(r.instance, r.status)
  ).length
  return [
    { label: "Instances", value: rows.length, icon: Server },
    {
      label: "Need attention",
      value: attention,
      tone: attention > 0 ? "bad" : "good",
    },
  ]
}

// The Disabled badge sits under the status badge, as on the instance cards
function RowContent({ instance, status }: Row) {
  const service = SERVICE_NAMES[instance.service]
  return (
    <span className="flex min-w-0 flex-1 items-start justify-between gap-2">
      <span className="flex min-w-0 flex-col gap-1">
        <span className="font-medium wrap-anywhere">{instance.name}</span>
        <span className="text-muted-foreground">
          {status.line ? `${service} · ${status.line}` : service}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <InstanceStatusBadge kind={status.kind} />
        <InstanceDisabledBadge enabled={instance.enabled} />
      </span>
    </span>
  )
}

const ROW = "-mx-2 flex items-center gap-2 rounded-md px-2 py-3"

const LINKED_ROW = cn(
  ROW,
  "hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
)

function RowChevron() {
  return (
    <ChevronRight
      aria-hidden
      className="size-4 shrink-0 text-muted-foreground"
    />
  )
}

/**
 * One instance and its status. The whole row links to the page that explains the status: the
 * last sync's results with the instance first, or the instance's panel for configuration errors.
 * An instance with neither is a plain row.
 */
function InstanceRow(row: Row) {
  const details = row.status.details
  const name = row.instance.name
  if (!details) {
    return (
      <li className={ROW}>
        <RowContent {...row} />
        {/* Keeps the badge in line with the badges of linked rows */}
        <span aria-hidden className="size-4 shrink-0" />
      </li>
    )
  }
  return (
    <li>
      {details.page === "syncResults" ? (
        <Link
          to="/syncs/$jobId"
          params={{ jobId: details.jobId }}
          search={{ instance: name }}
          className={LINKED_ROW}
        >
          <RowContent {...row} />
          <RowChevron />
        </Link>
      ) : (
        <Link
          to="/instances"
          search={{ instance: name }}
          className={LINKED_ROW}
        >
          <RowContent {...row} />
          <RowChevron />
        </Link>
      )}
    </li>
  )
}

function InstanceList(props: { rows: Row[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Instances</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/instances">
              Manage instances <ChevronRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ul className="divide-y" aria-label="Instances">
          {props.rows.map((row) => (
            <InstanceRow key={row.instance.name} {...row} />
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function Loading() {
  return (
    <Card aria-busy>
      <CardHeader aria-hidden>
        <Skeleton className="h-5 w-24" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function NoInstances() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No instances yet</CardTitle>
        <CardDescription>
          Add a Sonarr or Radarr server on the Instances page to start syncing.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild>
          <Link to="/instances">Go to Instances</Link>
        </Button>
      </CardFooter>
    </Card>
  )
}

/** The server's current problems: one alert for errors, one for warnings and notes. */
function ServerProblems(props: { diagnostics?: DiagnosticResponse[] }) {
  const all = props.diagnostics ?? []
  const lines = (list: DiagnosticResponse[]) =>
    list.map((d) => ({ id: d.id, message: d.message }))
  const errors = all.filter((d) => d.severity === "error")
  const warnings = all.filter((d) => d.severity !== "error")
  return (
    <>
      <ProblemListAlert
        title={
          errors.length === 1
            ? "1 server problem"
            : `${errors.length} server problems`
        }
        problems={lines(errors)}
      />
      <ProblemListAlert
        severity="warning"
        title={
          warnings.length === 1
            ? "1 server warning"
            : `${warnings.length} server warnings`
        }
        problems={lines(warnings)}
      />
    </>
  )
}

/**
 * Whether syncs work and what needs attention, read-only: counts of instances and of those that
 * need attention and the next scheduled sync under the title, then the server's current problems,
 * then each instance's status with problems first. The counts always show; a value that cannot
 * load reads "Unknown", and an alert at the top says why and offers Try again. Rows follow every
 * sync the server runs, whatever started it, without a reload. The Instances page is where the
 * user changes things.
 */
export function OverviewPage() {
  const list = useInstanceList()
  const schedule = useSyncGetSchedule()
  const diagnostics = useDiagnosticsList()
  const rows = list.data && sortedRows(list.data.instances)
  const failed = [
    { name: "instances", query: list },
    { name: "the schedule", query: schedule },
    { name: "server problems", query: diagnostics },
  ].filter((f) => f.query.isError)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Overview">
        <PageStats
          stats={[
            ...instanceStats(rows, list.isError),
            nextSyncStat(schedule.data, schedule.isError),
          ]}
        />
      </PageHeader>
      {failed.length > 0 && (
        // One alert for every request that failed: they usually fail for the same reason
        <LoadFailedAlert
          title={`Cannot load ${listed(failed.map((f) => f.name))}`}
          reason={errorMessage(failed[0].query.error)}
          retrying={failed.some((f) => f.query.isFetching)}
          onRetry={() => failed.forEach((f) => void f.query.refetch())}
        />
      )}
      <ServerProblems diagnostics={diagnostics.data?.diagnostics} />
      {list.isPending && <Loading />}
      {rows?.length === 0 && <NoInstances />}
      {rows && rows.length > 0 && <InstanceList rows={rows} />}
    </div>
  )
}
