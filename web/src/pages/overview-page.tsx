import { Link } from "@tanstack/react-router"

import { cn } from "cn"

import {
  useDiagnosticsList,
  useSyncGetSchedule,
  type DiagnosticResponse,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import { providerDataWait } from "@/api/provider-data"
import { InstanceDisabledBadge } from "@/components/instance-disabled-badge"
import { InstanceStatusBadge } from "@/components/instance-status-badge"
import {
  ListRow,
  ListRowLink,
  ROW_SURFACE,
  RowList,
} from "@/components/list-row"
import { MessageAlert } from "@/components/message-alert"
import { OutcomeIcon } from "@/components/outcome-icon"
import { PageHeader, type PageFact } from "@/components/page-header"
import { ProviderDataLoading } from "@/components/provider-data-loading"
import { ServiceLogo } from "@/components/service-logo"
import { SyncLabel } from "@/components/sync-label"
import { TextLink } from "@/components/text-link"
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
import { providerDataAlert } from "@/lib/provider-data-alert"
import { nextSyncFact } from "@/lib/sync-schedule"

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

/**
 * The name, its status and Disabled badges, then the service and last sync. The last sync's
 * warnings and notes show after the status only when the row leads to that sync's results.
 */
function rowContent({ instance, status }: Row) {
  const service = SERVICE_NAMES[instance.service]
  const outcomes =
    status.details?.page === "syncResults"
      ? instance.lastSync?.outcomeCounts
      : undefined
  return {
    icon: <ServiceLogo service={instance.service} />,
    name: instance.name,
    status: (
      <>
        <InstanceStatusBadge kind={status.kind} />
        <OutcomeIcon outcomes={outcomes} />
        <InstanceDisabledBadge enabled={instance.enabled} />
      </>
    ),
    line: status.line ? `${service} · ${status.line}` : service,
  }
}

/**
 * One instance and its status. The whole row links to the page that explains the status: the
 * last sync's results with the instance picked, or the instance's panel for configuration errors.
 * An instance with neither is a plain row.
 */
function InstanceRow(row: Row) {
  const details = row.status.details
  const name = row.instance.name
  return (
    <li>
      {!details && <ListRow {...rowContent(row)} aligned />}
      {details?.page === "syncResults" && (
        <ListRowLink
          to="/syncs/$jobId"
          params={{ jobId: details.jobId }}
          search={{ instance: name }}
          {...rowContent(row)}
        />
      )}
      {details?.page === "instance" && (
        <ListRowLink
          to="/instances"
          search={{ instance: name }}
          {...rowContent(row)}
        />
      )}
    </li>
  )
}

/**
 * A heading and its rows; the first section on the page also links to the Instances page. The
 * heading wraps in its own column, so Manage instances keeps the top right.
 */
function InstanceSection(props: {
  title: string
  rows: Row[]
  manageLink?: boolean
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start gap-4">
        <h2 className="min-w-0 flex-1 font-heading text-lg font-semibold">
          {props.title}
        </h2>
        {props.manageLink && (
          <TextLink to="/instances" className="mt-1">
            Manage instances
          </TextLink>
        )}
      </div>
      <RowList label={props.title}>
        {props.rows.map((row) => (
          <InstanceRow key={row.instance.name} {...row} />
        ))}
      </RowList>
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
        <div
          key={i}
          className={cn(ROW_SURFACE, "flex items-center gap-3 p-4")}
          aria-hidden
        >
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-col gap-1">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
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
    list.map((d) => ({ id: d.id, message: d.message, docs: d.links }))
  const errors = all.filter((d) => d.severity === "error")
  const warnings = all.filter((d) => d.severity !== "error")
  return (
    <>
      <MessageAlert
        title={
          errors.length === 1
            ? "1 server problem"
            : `${errors.length} server problems`
        }
        messages={lines(errors)}
      />
      <MessageAlert
        severity="warning"
        title={
          warnings.length === 1
            ? "1 server warning"
            : `${warnings.length} server warnings`
        }
        messages={lines(warnings)}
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
  const wait = providerDataWait(list)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        facts={[
          ...instanceFacts(rows, list.isError || wait !== undefined),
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
        <MessageAlert
          title={`Cannot load ${listed(failed.map((f) => f.name))}`}
          messages={[errorMessage(failed[0].query.error)]}
          retrying={failed.some((f) => f.query.isFetching)}
          onRetry={() => failed.forEach((f) => void f.query.refetch())}
        />
      )}
      <MessageAlert {...sync.problemsAlert} />
      <ServerProblems diagnostics={diagnostics.data?.diagnostics} />
      {wait === "unavailable" && (
        <MessageAlert {...providerDataAlert(list.failureReason, "instances")} />
      )}
      {wait === "loading" && <ProviderDataLoading />}
      {list.isPending && !wait && <Loading />}
      {rows?.length === 0 && <NoInstances />}
      {rows && rows.length > 0 && <InstanceSections rows={rows} />}
    </div>
  )
}
