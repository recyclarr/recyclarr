import { Link } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"

import { cn } from "cn"

import {
  useDiagnosticsList,
  useSyncGetSchedule,
  type DiagnosticResponse,
  type InstanceResponse,
  type SyncScheduleResponse,
} from "@/api/generated/recyclarr"
import { InstanceDisabledBadge } from "@/components/instance-disabled-badge"
import { InstanceStatusBadge } from "@/components/instance-status-badge"
import { LoadFailedAlert } from "@/components/load-failed-alert"
import { PageHeader, type PageFact } from "@/components/page-header"
import { ProblemListAlert } from "@/components/problem-list-alert"
import { SyncLabel } from "@/components/sync-label"
import { SyncProblemsAlert } from "@/components/sync-problems-alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useSyncReports } from "@/hooks/use-sync-reports"
import {
  errorMessage,
  instanceStatus,
  isSkippedBySyncAll,
  needsAttention,
  SERVICE_NAMES,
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
function sortedRows(
  instances: InstanceResponse[],
  isBusy: (instance: InstanceResponse) => boolean
): Row[] {
  return instances
    .map((instance) => ({
      instance,
      status: instanceStatus(instance, isBusy(instance)),
    }))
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

/**
 * The next scheduled sync, or that the schedule is off; left out when the schedule cannot load,
 * and a placeholder while it loads.
 */
function nextSyncFact(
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

/**
 * How many instances there are, and "Nothing needs attention" when none of them does; left out
 * when the list cannot load, and a placeholder while it loads.
 */
function instanceFacts(rows: Row[] | undefined, failed: boolean): PageFact[] {
  if (failed) return []
  if (!rows) return [{ loading: true }]
  const count: PageFact = {
    text: rows.length === 1 ? "1 instance" : `${rows.length} instances`,
  }
  const calm =
    rows.length > 0 && !rows.some((r) => needsAttention(r.instance, r.status))
  return calm
    ? [count, { text: "Nothing needs attention", tone: "good" }]
    : [count]
}

// The Disabled badge sits under the status badge, as on the instance cards
function RowContent({ instance, status }: Row) {
  const service = SERVICE_NAMES[instance.service]
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-base font-semibold wrap-anywhere">
          {instance.name}
        </span>
        <span className="text-sm text-muted-foreground">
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

const ROW = "flex items-center gap-4 rounded-lg bg-muted/60 p-4"

const LINKED_ROW = cn(
  ROW,
  "hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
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

function ManageLink() {
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/instances">
        Manage instances <ChevronRight />
      </Link>
    </Button>
  )
}

/** A heading and its rows; the first section on the page also links to the Instances page. */
function InstanceSection(props: {
  title: string
  rows: Row[]
  manageLink?: boolean
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="font-heading text-lg font-semibold">{props.title}</h2>
        {props.manageLink && <ManageLink />}
      </div>
      <ul className="flex flex-col gap-2" aria-label={props.title}>
        {props.rows.map((row) => (
          <InstanceRow key={row.instance.name} {...row} />
        ))}
      </ul>
    </section>
  )
}

/**
 * Instances that need attention in their own section above the rest; when none does, one section
 * with every instance.
 */
function InstanceSections(props: { rows: Row[] }) {
  const attention = props.rows.filter((r) =>
    needsAttention(r.instance, r.status)
  )
  if (attention.length === 0) {
    return <InstanceSection title="Instances" rows={props.rows} manageLink />
  }
  const rest = props.rows.filter((r) => !attention.includes(r))
  return (
    <>
      <InstanceSection
        title={
          attention.length === 1
            ? "1 needs attention"
            : `${attention.length} need attention`
        }
        rows={attention}
        manageLink
      />
      {rest.length > 0 && (
        <InstanceSection title="Everything else" rows={rest} />
      )}
    </>
  )
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy>
      <Skeleton className="h-6 w-32" aria-hidden />
      {[0, 1, 2].map((i) => (
        <div key={i} className={cn(ROW, "flex-col items-start")} aria-hidden>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
      ))}
    </div>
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
 * Whether syncs work and what needs attention: the instance count and the next scheduled sync
 * under the title, then the server's current problems, then the instances that need attention in
 * their own section above the rest. A fact that cannot load is left out, and an alert at the top
 * says why and offers Try again. Sync all starts a sync of every instance it covers; rows follow
 * every sync the server runs, whatever started it, without a reload, and each sync's result shows
 * as `useSyncReports` describes. The Instances page is where the user changes instances.
 */
export function OverviewPage() {
  const sync = useSyncReports()
  const { list, isBusy } = sync
  const schedule = useSyncGetSchedule()
  const diagnostics = useDiagnosticsList()
  const instances = list.data?.instances ?? []
  const rows = list.data && sortedRows(instances, isBusy)
  const anySyncing = instances.some(isBusy)
  const failed = [
    { name: "instances", query: list },
    { name: "the schedule", query: schedule },
    { name: "server problems", query: diagnostics },
  ].filter((f) => f.query.isError)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        facts={[
          ...instanceFacts(rows, list.isError),
          ...nextSyncFact(schedule.data, schedule.isError),
        ]}
        actions={
          <Button
            disabled={anySyncing || instances.every(isSkippedBySyncAll)}
            onClick={() => sync.start()}
          >
            <SyncLabel syncing={anySyncing} idle="Sync all" />
          </Button>
        }
      />
      {failed.length > 0 && (
        // One alert for every request that failed: they usually fail for the same reason
        <LoadFailedAlert
          title={`Cannot load ${listed(failed.map((f) => f.name))}`}
          reason={errorMessage(failed[0].query.error)}
          retrying={failed.some((f) => f.query.isFetching)}
          onRetry={() => failed.forEach((f) => void f.query.refetch())}
        />
      )}
      <SyncProblemsAlert
        problems={sync.problems}
        onDismiss={sync.dismissProblems}
      />
      <ServerProblems diagnostics={diagnostics.data?.diagnostics} />
      {list.isPending && <Loading />}
      {rows?.length === 0 && <NoInstances />}
      {rows && rows.length > 0 && <InstanceSections rows={rows} />}
    </div>
  )
}
