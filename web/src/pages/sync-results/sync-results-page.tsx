import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { CircleAlert, Eye } from "lucide-react"

import { ApiError, UnexpectedResponseError } from "@/api/fetch"
import {
  useSyncGetJob,
  useSyncGetResults,
  type GetSyncJobResponse,
} from "@/api/generated/recyclarr"
import { LoadFailedAlert } from "@/components/load-failed-alert"
import { PageHeader } from "@/components/page-header"
import { PageStats, type PageStat } from "@/components/page-stats"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage, timeAgo } from "@/lib/instance-display"

import { CollapseAll, useOpenness } from "./collapse-all"
import {
  errorRowKeys,
  InstanceResultCard,
  instanceKey,
  rowKeys,
} from "./instance-result-card"
import { SYNC_RESULTS } from "./sync-result-badge"
import {
  finishedView,
  isJobActive,
  needsAttention,
  runningView,
  type SyncResultsView,
} from "./sync-results-model"

const TITLE = "Sync results"

/** How often the page checks a waiting or running sync. */
const FOLLOW_MS = 1000

function stats(view?: SyncResultsView): PageStat[] {
  const result = view?.result && SYNC_RESULTS[view.result]
  return [
    {
      label: "Result",
      value: view && (result ? result.label : "Running"),
      note: view?.resultNote,
      tone: result?.tone,
    },
    {
      label: view?.when.label ?? "Finished",
      value: view && (view.when.at ? timeAgo(view.when.at) : "Unknown"),
    },
    { label: "Started by", value: view?.startedBy },
    { label: "Instances", value: view?.instances.length },
  ]
}

function Loading() {
  return (
    <div className="flex flex-col gap-3" aria-busy>
      {[0, 1, 2].map((i) => (
        <Card key={i} aria-hidden>
          <CardContent className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-56" />
            </div>
            <Skeleton className="h-5 w-20 rounded-4xl" />
          </CardContent>
        </Card>
      ))}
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
          <Link to="/overview">Go to Overview</Link>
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

/** The instances of a sync, with Collapse all above them, and any banner about the whole sync. */
function Results(props: { view: SyncResultsView; focus?: string }) {
  const { view } = props
  const openness = useOpenness(() =>
    view.instances.flatMap((i) => [
      ...(needsAttention(i.kind) ||
      i.name.toLowerCase() === props.focus?.toLowerCase()
        ? [instanceKey(i)]
        : []),
      ...errorRowKeys(i),
    ])
  )
  const everything = view.instances.flatMap((i) => [
    instanceKey(i),
    ...rowKeys(i),
  ])
  return (
    <>
      {view.preview && (
        <Alert>
          <Eye />
          <AlertTitle>Preview: nothing was changed</AlertTitle>
          <AlertDescription>
            This sync shows what it would change. Sync without preview to apply
            the changes.
          </AlertDescription>
        </Alert>
      )}
      {view.fault && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>The sync did not finish</AlertTitle>
          <AlertDescription>
            An unexpected error stopped it. The server log has the details under
            reference {view.fault}.
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        {!view.running && (
          <div className="flex justify-end">
            <CollapseAll
              keys={everything}
              openness={openness}
              size="sm"
              label="instances and resource types"
            />
          </div>
        )}
        {view.instances.map((i) => (
          <InstanceResultCard
            key={i.name}
            instance={i}
            preview={view.preview}
            openness={openness}
          />
        ))}
      </div>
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
 * changed or could not change, and why. `focus` names an instance to show first and open. A sync
 * that waits or runs shows each instance's progress. A sync the server no longer has, a skipped
 * scheduled sync, and a failed request each show their own message in place of the instances.
 */
export function SyncResultsPage(props: { jobId: string; focus?: string }) {
  const job = useSyncGetJob(props.jobId, {
    query: {
      // Same pace as the Instances page while a sync runs; a finished job never changes
      refetchInterval: (query) =>
        query.state.data && isJobActive(query.state.data) ? FOLLOW_MS : false,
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
          <LoadFailedAlert
            title="Cannot load this sync"
            reason={errorMessage(job.error)}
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
    const view = runningView(job.data, props.focus)
    return (
      <Page stats={stats(view)} preview={view.preview}>
        <Results key="running" view={view} focus={props.focus} />
      </Page>
    )
  }

  if (results.isError) {
    return (
      <Page>
        <LoadFailedAlert
          title="Cannot load the sync results"
          reason={errorMessage(results.error)}
          retrying={results.isFetching}
          onRetry={() => void results.refetch()}
        />
      </Page>
    )
  }

  if (!job.data || !results.data) {
    return (
      <Page stats={stats()}>
        <Loading />
      </Page>
    )
  }

  const view = finishedView(job.data, results.data, props.focus)
  return (
    <Page stats={stats(view)} preview={view.preview}>
      <Results key="finished" view={view} focus={props.focus} />
    </Page>
  )
}

const PREVIEW_LABEL = { text: "Preview", icon: Eye }

function Page(props: {
  stats?: PageStat[]
  preview?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={TITLE}
        label={props.preview ? PREVIEW_LABEL : undefined}
      >
        {props.stats && <PageStats stats={props.stats} />}
      </PageHeader>
      {props.children}
    </div>
  )
}
