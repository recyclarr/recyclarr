import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"

import { cn } from "cn"

import { ApiError, UnexpectedResponseError } from "@/api/fetch"
import {
  useSyncGetJob,
  useSyncGetResults,
  type GetSyncJobResponse,
} from "@/api/generated/recyclarr"
import { CountLine, type Count } from "@/components/count-line"
import {
  ExpandableList,
  type ExpandableItem,
} from "@/components/expandable-list"
import { PREVIEW_LABEL } from "@/components/label-tag"
import { ListDetail, type ListDetailItem } from "@/components/list-detail"
import { ROW_SURFACE } from "@/components/list-row"
import { MessageAlert } from "@/components/message-alert"
import { PageHeader, type PageFact } from "@/components/page-header"
import { ServiceLogo } from "@/components/service-logo"
import { SYNC_RESULTS, SyncResultBadge } from "@/components/sync-result-badge"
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
import { errorMessage, SERVICE_NAMES, timeAgo } from "@/lib/instance-display"
import {
  SEVERITIES,
  SEVERITY_ORDER,
  severityCount,
} from "@/lib/outcome-severity"
import { isJobActive, POLL_SYNCING_MS } from "@/lib/sync-polling"

import { ChangeGroups } from "./change-groups"
import {
  actionCount,
  CHANGE_ACTIONS,
  finishedView,
  problemTotal,
  runningView,
  type Change,
  type InstanceResultView,
  type ResourceTypeView,
  type ResultProblem,
  type SyncResultsView,
} from "./sync-results-model"

const TITLE = "Sync results"

const LOADING_FACTS: PageFact[] = [
  { loading: true },
  { loading: true },
  { loading: true },
]

/**
 * The sync's result, when it started or finished, what started it, and how many instances it
 * includes. A time the server did not record is left out.
 */
function facts(view: SyncResultsView): PageFact[] {
  const result = view.result && SYNC_RESULTS[view.result]
  const count = view.instances.length
  const { when } = view
  return [
    result
      ? { text: result.label, tone: result.tone, outcomes: view.outcomes }
      : { text: "Running" },
    ...(when.at
      ? [{ text: `${when.label.toLowerCase()} ${timeAgo(when.at)}` }]
      : []),
    { text: view.startedBy },
    { text: count === 1 ? "1 instance" : `${count} instances` },
  ]
}

/** Placeholder rows in the place of the instance list. */
function Loading() {
  return (
    <div className="@container">
      <div className="flex flex-col gap-2 @3xl:w-72" aria-busy>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={cn(ROW_SURFACE, "flex items-center gap-2 p-3")}
            aria-hidden
          >
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-5 w-20 rounded-4xl" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** A card in place of the instances when the sync has no results to show. */
function NoResults(props: {
  title: string
  description: string
  action: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{props.title}</CardTitle>
        <CardDescription>{props.description}</CardDescription>
      </CardHeader>
      <CardFooter>{props.action}</CardFooter>
    </Card>
  )
}

function NoLongerAvailable() {
  return (
    <NoResults
      title="This sync is no longer available"
      description="The server keeps the last 50 finished syncs and deletes older ones."
      action={
        <Button asChild>
          <Link to="/syncs">Go to Sync history</Link>
        </Button>
      }
    />
  )
}

function DidNotRun(props: { job: GetSyncJobResponse }) {
  const other = props.job.skippedBecause?.jobId
  return (
    <NoResults
      title="This scheduled sync did not run"
      description="Another sync was running at its scheduled time."
      action={
        other && (
          <Button asChild>
            <Link to="/syncs/$jobId" params={{ jobId: other }}>
              View that sync
            </Link>
          </Button>
        )
      }
    />
  )
}

/** The one place the page says the sync stopped early, and why when the server logged it. */
function StoppedEarly(props: { reference?: string }) {
  return (
    <MessageAlert
      title="The sync did not finish"
      messages={[
        props.reference
          ? `Unexpected error. Server log reference: \`${props.reference}\`.`
          : "The server stopped during the sync.",
      ]}
    />
  )
}

/**
 * Problem counts by severity, errors first, counting each outcome a grouped line stands for;
 * errors and warnings take their status color.
 */
function problemCounts(problems: ResultProblem[]): Count[] {
  return SEVERITY_ORDER.flatMap((s) => {
    const n = problemTotal(problems.filter((p) => p.severity === s))
    return n > 0
      ? [{ text: severityCount(s, n), tone: SEVERITIES[s].tone }]
      : []
  })
}

/** One alert per severity, errors first, titled with how many outcomes it stands for. */
function ProblemAlerts(props: {
  problems: ResultProblem[]
  headingLevel: 3 | 4
}) {
  return SEVERITY_ORDER.map((s) => {
    const problems = props.problems.filter((p) => p.severity === s)
    return (
      <MessageAlert
        key={s}
        severity={s}
        headingLevel={props.headingLevel}
        title={severityCount(s, problemTotal(problems))}
        messages={problems.map(({ subject, message, list }, i) => ({
          id: `problem-${i}`,
          subject,
          message,
          list,
        }))}
      />
    )
  })
}

function changeCounts(changes: Change[], preview: boolean): Count[] {
  return CHANGE_ACTIONS.flatMap((a) => {
    const n = changes.filter((c) => c.action === a).length
    return n > 0 ? [{ text: actionCount(a, n, preview) }] : []
  })
}

/**
 * The line of a resource type with nothing to list. A skipped one says why when another resource
 * type blocked it, and otherwise has none: its badge says it.
 */
function quietText(r: ResourceTypeView) {
  if (r.kind === "skipped") return r.skippedBecause
  return r.kind === "failed" ? "Nothing synced" : "No changes"
}

/**
 * One resource type: its counts, or a quiet line when it has nothing to list, and when it does,
 * its problems, changes, and how many items already matched.
 */
function resourceTypeItem(
  r: ResourceTypeView,
  preview: boolean
): ExpandableItem {
  const counts = [
    ...problemCounts(r.problems),
    ...changeCounts(r.changes, preview),
  ]
  const quiet = quietText(r)
  if (counts.length === 0) {
    return {
      key: r.key,
      title: r.title,
      status: <SyncResultBadge kind={r.kind} />,
      line: quiet && <span className="text-muted-foreground">{quiet}</span>,
    }
  }
  return {
    key: r.key,
    title: r.title,
    status: <SyncResultBadge kind={r.kind} />,
    line: <CountLine counts={counts} />,
    details: (
      <>
        {r.skippedBecause && (
          <span className="text-muted-foreground">{r.skippedBecause}</span>
        )}
        <ProblemAlerts problems={r.problems} headingLevel={4} />
        <ChangeGroups title={r.title} changes={r.changes} preview={preview} />
        {r.unchanged > 0 && (
          <span className="text-muted-foreground">{r.unchanged} unchanged</span>
        )}
      </>
    ),
  }
}

/**
 * Why an instance has no results to show: the sync still runs, stopped before or during it, or
 * the instance has nothing to sync.
 */
function noResultsText(instance: InstanceResultView, running: boolean) {
  // The server keeps every instance's results until the whole sync ends
  if (running) return "Results show when every instance has finished syncing."
  if (instance.stopped === "before")
    return "The sync stopped before this instance."
  if (instance.stopped === "during")
    return "The sync stopped during this instance."
  return "Nothing to sync."
}

const allProblems = (i: InstanceResultView) => [
  ...i.problems,
  ...i.resourceTypes.flatMap((r) => r.problems),
]

/**
 * One instance in the split: its name and result in the list; in the detail, its service, how
 * many items changed, and every problem count under the name, then problems about the whole
 * instance, then each resource type, every one open (UX rules, Lists).
 */
function instanceItem(
  instance: InstanceResultView,
  view: SyncResultsView
): ListDetailItem {
  const { service } = instance
  const lead = [service && SERVICE_NAMES[service], instance.line]
    .filter(Boolean)
    .join(" · ")
  const counts = [
    ...(lead ? [{ text: lead }] : []),
    ...problemCounts(allProblems(instance)),
  ]
  const empty =
    instance.problems.length === 0 && instance.resourceTypes.length === 0
  return {
    key: instance.name,
    // A sync that still runs or stopped early does not know every service, so its list has no logos
    icon: service && view.instances.every((i) => i.service) && (
      <ServiceLogo service={service} size="sm" />
    ),
    name: instance.name,
    status: <SyncResultBadge kind={instance.kind} />,
    outcomes: instance.outcomes,
    line: <CountLine counts={counts} />,
    action: (
      <TextLink to="/instances/$name" params={{ name: instance.name }}>
        Go to instance
      </TextLink>
    ),
    content: empty ? (
      <p className="text-muted-foreground">
        {noResultsText(instance, view.running)}
      </p>
    ) : (
      <>
        <ProblemAlerts problems={instance.problems} headingLevel={3} />
        {instance.resourceTypes.length > 0 && (
          <ExpandableList
            label={`${instance.name} resource types`}
            level={3}
            items={instance.resourceTypes.map((r) =>
              resourceTypeItem(r, view.preview)
            )}
          />
        )}
      </>
    ),
  }
}

/**
 * The instances of a sync as a list and detail split, and above it any alert about the whole
 * sync. `picked` names the instance the detail shows.
 */
function Results(props: {
  view: SyncResultsView
  picked?: string
  onPick: (name: string) => void
}) {
  const { view } = props
  return (
    <>
      {view.stoppedEarly && <StoppedEarly {...view.stoppedEarly} />}
      <ListDetail
        label="Instances"
        items={view.instances.map((i) => instanceItem(i, view))}
        picked={props.picked}
        onPick={props.onPick}
      />
    </>
  )
}

// A proxy's 404 page says nothing about the sync, so it shows as a failed load instead
const isGone = (error: unknown) =>
  error instanceof ApiError &&
  !(error instanceof UnexpectedResponseError) &&
  (error.status === 404 || error.status === 400)

/**
 * One sync's results: for each instance, the result of each resource type and the items it
 * changed or could not change, and why. The instances form a list and detail split; `instance`
 * names the one the detail shows, and the page reports picking another through `onInstanceChange`.
 * A sync that waits or runs shows each instance's progress. A sync the server no longer has, a
 * skipped scheduled sync, and a failed request each show their own message in place of the
 * instances.
 */
export function SyncResultsPage(props: {
  jobId: string
  instance?: string
  onInstanceChange: (name: string) => void
}) {
  const job = useSyncGetJob(props.jobId, {
    query: {
      // A finished job never changes
      refetchInterval: (query) =>
        query.state.data && isJobActive(query.state.data)
          ? POLL_SYNCING_MS
          : false,
      staleTime: (query) =>
        query.state.data && !isJobActive(query.state.data) ? Infinity : 0,
    },
  })
  const ended =
    job.data !== undefined &&
    !isJobActive(job.data) &&
    job.data.status !== "Skipped"
  // Requested only once the job ended, so the server never answers 409; results never change
  const results = useSyncGetResults(props.jobId, {
    query: { enabled: ended, staleTime: Infinity },
  })

  if (job.isError) {
    return (
      <Page>
        {isGone(job.error) ? (
          <NoLongerAvailable />
        ) : (
          <MessageAlert
            title="Cannot load this sync"
            messages={[errorMessage(job.error)]}
            retrying={job.isFetching}
            onRetry={() => void job.refetch()}
          />
        )}
      </Page>
    )
  }

  if (job.data?.status === "Skipped") {
    return (
      <Page>
        <DidNotRun job={job.data} />
      </Page>
    )
  }

  if (job.data && isJobActive(job.data)) {
    const view = runningView(job.data)
    return (
      <Page facts={facts(view)} preview={view.preview}>
        <Results
          view={view}
          picked={props.instance}
          onPick={props.onInstanceChange}
        />
      </Page>
    )
  }

  if (results.isError) {
    return (
      <Page>
        <MessageAlert
          title="Cannot load the sync results"
          messages={[errorMessage(results.error)]}
          retrying={results.isFetching}
          onRetry={() => void results.refetch()}
        />
      </Page>
    )
  }

  if (!job.data || !results.data) {
    return (
      <Page facts={LOADING_FACTS}>
        <Loading />
      </Page>
    )
  }

  const view = finishedView(job.data, results.data)
  return (
    <Page facts={facts(view)} preview={view.preview}>
      <Results
        view={view}
        picked={props.instance}
        onPick={props.onInstanceChange}
      />
    </Page>
  )
}

function Page(props: {
  facts?: PageFact[]
  preview?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={TITLE}
        facts={props.facts}
        label={props.preview ? PREVIEW_LABEL : undefined}
      />
      {props.children}
    </div>
  )
}
