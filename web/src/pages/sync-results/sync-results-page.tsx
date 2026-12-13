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
import { PageHeader, type PageFact } from "@/components/page-header"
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
  runningView,
  type SyncResultsView,
} from "./sync-results-model"

const TITLE = "Sync results"

/** How often the page checks a waiting or running sync. */
const FOLLOW_MS = 1000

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
    result ? { text: result.label, tone: result.tone } : { text: "Running" },
    ...(when.at
      ? [{ text: `${when.label.toLowerCase()} ${timeAgo(when.at)}` }]
      : []),
    { text: view.startedBy },
    { text: count === 1 ? "1 instance" : `${count} instances` },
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

/** The one place the page says the sync stopped early, and why when the server logged it. */
function StoppedEarly(props: { reference?: string }) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>The sync did not finish</AlertTitle>
      <AlertDescription>
        {props.reference
          ? `Unexpected error. Server log reference: ${props.reference}.`
          : "The server stopped during the sync."}
      </AlertDescription>
    </Alert>
  )
}

/**
 * The instances of a sync, with Collapse all above them, and any banner about the whole sync.
 * Every instance starts closed, so the page opens as a short list the user drills into; inside
 * each, the resource types with errors start open.
 */
function Results(props: { view: SyncResultsView }) {
  const { view } = props
  const openness = useOpenness(() => view.instances.flatMap(errorRowKeys))
  const everything = view.instances.flatMap((i) => [
    instanceKey(i),
    ...rowKeys(i),
  ])
  return (
    <>
      {view.stoppedEarly && <StoppedEarly {...view.stoppedEarly} />}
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
 * changed or could not change, and why. `focus` names an instance to show first. A sync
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
      <Page facts={facts(view)} preview={view.preview}>
        <Results key="running" view={view} />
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
      <Page facts={LOADING_FACTS}>
        <Loading />
      </Page>
    )
  }

  const view = finishedView(job.data, results.data, props.focus)
  return (
    <Page facts={facts(view)} preview={view.preview}>
      <Results key="finished" view={view} />
    </Page>
  )
}

const PREVIEW_LABEL = { text: "Preview", icon: Eye }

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
