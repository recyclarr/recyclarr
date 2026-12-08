import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Eye,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"

import {
  getDiagnosticsListQueryKey,
  getInstancesListQueryKey,
  instancesDelete,
  useDiagnosticsList,
  type ConfigFileErrorDiagnosticData,
  type DiagnosticResponse,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import { InstanceDisabledBadge } from "@/components/instance-disabled-badge"
import { InstanceStatusBadge } from "@/components/instance-status-badge"
import { LoadFailedAlert } from "@/components/load-failed-alert"
import { PageHeader } from "@/components/page-header"
import { ProblemListAlert } from "@/components/problem-list-alert"
import { Badge } from "@/components/ui/badge"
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { DeleteInstanceDialog } from "./delete-instance-dialog"
import { InstanceFormSheet, type FormTarget } from "./instance-form-sheet"
import {
  errorMessage,
  instanceStatus,
  isNotSyncing,
  isSkippedBySyncAll,
  SERVICE_NAMES,
} from "@/lib/instance-display"

import { ALL_INSTANCES, type SyncOutcome } from "./sync-outcome"
import { useSyncTracking } from "./use-sync-tracking"

/** A sync button's icon and label: a spinner and "Syncing" while busy. */
function SyncLabel(props: { syncing: boolean; idle: string }) {
  return props.syncing ? (
    <>
      <LoaderCircle className="animate-spin" /> Syncing
    </>
  ) : (
    <>
      <RefreshCw /> {props.idle}
    </>
  )
}

/**
 * One instance: its name, service, status badge, and a Disabled badge under the status when it is
 * turned off. The card carries no status details; the panel and the sync results show them. A YAML
 * instance is read-only here: it shows a "YAML" badge with its file, opens the panel in view mode,
 * and its delete button is locked but still explains why in its tooltip. An instance that syncs
 * skip cannot start a sync, and neither can one that a waiting or running sync already includes.
 * A disabled instance can: Sync now names it.
 */
function InstanceCard(props: {
  instance: InstanceResponse
  syncing: boolean
  onSync: () => void
  onOpen: () => void
  onDelete: () => void
}) {
  const { instance, syncing } = props
  const service = SERVICE_NAMES[instance.service]
  const version = instance.lastSync?.serviceVersion
  const fromYaml = instance.source === "yaml"
  const deleteLabel = `Delete ${instance.name}`
  const status = instanceStatus(instance, syncing)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{instance.name}</CardTitle>
        <CardDescription>
          {version ? `${service} v${version}` : service}
        </CardDescription>
        {/* gap-1 keeps two badges within the name and service lines, so cards keep one height */}
        <CardAction className="flex flex-col items-end gap-1">
          <InstanceStatusBadge kind={status.kind} />
          <InstanceDisabledBadge enabled={instance.enabled} />
        </CardAction>
      </CardHeader>
      {/* Always rendered and one badge tall, so cards with and without a file share one shape */}
      <CardContent className="min-h-6 text-sm text-muted-foreground">
        {fromYaml && (
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant="outline">
              <Lock /> YAML
            </Badge>
            <span className="wrap-anywhere">{instance.file}</span>
          </span>
        )}
      </CardContent>
      {/* mt-auto lines up the footers of cards that the grid stretches to one height */}
      <CardFooter className="mt-auto gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={syncing || isNotSyncing(instance)}
          onClick={props.onSync}
        >
          <SyncLabel syncing={syncing} idle="Sync now" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-label={`${fromYaml ? "View" : "Edit"} ${instance.name}`}
          onClick={props.onOpen}
        >
          {fromYaml ? <Eye /> : <Pencil />} {fromYaml ? "View" : "Edit"}
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              aria-label={deleteLabel}
              aria-disabled={fromYaml || undefined}
              onClick={fromYaml ? undefined : props.onDelete}
            >
              <Trash2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {fromYaml
              ? `${instance.name} comes from a YAML file. Remove it from the file to delete it.`
              : deleteLabel}
          </TooltipContent>
        </Tooltip>
      </CardFooter>
    </Card>
  )
}

function LoadingCards() {
  return [0, 1, 2].map((i) => (
    <Card key={i} aria-hidden>
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-20" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-48" />
      </CardContent>
      <CardFooter className="gap-2">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-7 w-16" />
      </CardFooter>
    </Card>
  ))
}

/** The YAML files the server cannot read, from its `configFileUnreadable` diagnostics. */
function unreadableFiles(diagnostics: DiagnosticResponse[] = []) {
  return diagnostics
    .filter((d) => d.code === "configFileUnreadable")
    .map((d) => ({ id: d.id, ...(d.data as ConfigFileErrorDiagnosticData) }))
}

/** One alert for every unreadable file. */
function FilesUnreadable(props: { files: ReturnType<typeof unreadableFiles> }) {
  const count = props.files.length
  return (
    <ProblemListAlert
      title={
        count === 1
          ? "Cannot read a configuration file"
          : `Cannot read ${count} configuration files`
      }
      problems={props.files.map((f) => ({
        id: f.id,
        subject: f.file ?? "All configuration files",
        message: f.error,
      }))}
    />
  )
}

function NoInstances(props: { onAdd: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No instances yet</CardTitle>
        <CardDescription>
          Add a Sonarr or Radarr server to start syncing.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button onClick={props.onAdd}>
          <Plus /> Add instance
        </Button>
      </CardFooter>
    </Card>
  )
}

/** Why an instance did not sync, and the sync whose results tell more, if it ran. */
type SyncProblem = { reason: string; jobId?: string }

/**
 * One alert for every instance whose latest sync, or refused start, did not sync, titled with
 * their count so no name repeats. Each line gives the one-line reason, which the card's badge
 * cannot say; a line for a sync that ran links to its results, with that instance first.
 */
function SyncProblems(props: {
  problems: ReadonlyMap<string, SyncProblem>
  onDismiss: () => void
}) {
  const problems = [...props.problems].map(([name, { reason, jobId }]) => ({
    id: name,
    subject: name,
    message: reason,
    link: jobId
      ? {
          label: "Details",
          to: "/syncs/$jobId" as const,
          params: { jobId },
          search: { instance: name },
        }
      : undefined,
  }))
  const instances = problems.filter((p) => p.subject !== ALL_INSTANCES).length
  return (
    <ProblemListAlert
      title={
        instances === 0
          ? "No instances synced"
          : `${instances} ${instances === 1 ? "instance" : "instances"} did not sync`
      }
      problems={problems}
      onDismiss={props.onDismiss}
    />
  )
}

const sameTarget = (a: FormTarget, b: FormTarget) =>
  a.mode === b.mode &&
  (a.mode === "add" || (b.mode !== "add" && a.instance === b.instance))

/** The panel for an existing instance: view for a YAML instance, edit for an API instance. */
const panelOf = (instance: InstanceResponse): FormTarget => ({
  mode: instance.source === "yaml" ? "view" : "edit",
  instance,
})

/**
 * Lists every Sonarr and Radarr instance the server knows, from YAML files and from the API, with
 * add, edit, and delete for API instances, and starts syncs. Unreadable YAML files show as alerts
 * above the list. Every sync the server runs, whatever started it, shows on its cards, and its
 * result shows when it ends: a pop-up for instances that synced, and an alert line for each that
 * did not, kept until a later sync of that instance succeeds or the user dismisses the alert.
 *
 * `openInstance` names the instance whose panel is open, so other pages can link to it; the page
 * reports opening and closing that panel through `onOpenInstanceChange`. A name the server does
 * not have opens an alert instead, and dismissing it clears the name. The Add panel has no name
 * and stays inside the page.
 */
export function InstancesPage(props: {
  openInstance?: string
  onOpenInstanceChange: (name?: string) => void
}) {
  const queryClient = useQueryClient()
  const [syncProblems, setSyncProblems] = useState<
    ReadonlyMap<string, SyncProblem>
  >(new Map())
  const { list, start, isBusy } = useSyncTracking(showOutcomes)
  const diagnostics = useDiagnosticsList()
  const [adding, setAdding] = useState(false)
  const [deleteName, setDeleteName] = useState("")
  const [deleteOpen, setDeleteOpen] = useState(false)

  const instances = list.data?.instances ?? []
  const loading = list.isPending
  const anySyncing = instances.some(isBusy)

  const named = props.openInstance?.toLowerCase()
  const linked = instances.find((i) => i.name.toLowerCase() === named)
  const unknownName = list.isSuccess && !linked ? props.openInstance : undefined
  const openTarget: FormTarget | undefined = adding
    ? { mode: "add" }
    : linked && panelOf(linked)
  // The last panel shown, so a closing panel keeps its content while it slides out
  const [formTarget, setFormTarget] = useState<FormTarget>({ mode: "add" })
  if (openTarget && !sameTarget(openTarget, formTarget)) {
    setFormTarget(openTarget)
  }

  function showOutcomes(outcomes: SyncOutcome[]) {
    const synced = outcomes.filter((o) => o.synced).map((o) => o.name)
    if (synced.length === 1) toast.success(`${synced[0]}: synced`)
    if (synced.length > 1) toast.success(`${synced.length} instances synced`)
    setSyncProblems((current) => {
      const next = new Map(current)
      for (const o of outcomes) {
        if (o.synced) next.delete(o.name)
        else next.set(o.name, { reason: o.reason, jobId: o.jobId })
      }
      return next
    })
  }

  function startSync(names?: string[]) {
    // A new Sync all request replaces the line of one the server refused
    if (!names) {
      setSyncProblems((current) => {
        const next = new Map(current)
        next.delete(ALL_INSTANCES)
        return next
      })
    }
    void start(names)
  }

  // A write can change other instances' status and the server's diagnostics too
  function refresh() {
    void queryClient.invalidateQueries({ queryKey: getInstancesListQueryKey() })
    void queryClient.invalidateQueries({
      queryKey: getDiagnosticsListQueryKey(),
    })
  }

  function closePanel() {
    if (adding) setAdding(false)
    else props.onOpenInstanceChange(undefined)
  }

  function saved(instance: InstanceResponse) {
    refresh()
    closePanel()
    toast.success(`${instance.name}: saved`)
  }

  function deleted(name: string) {
    refresh()
    setDeleteOpen(false)
    toast.success(`${name}: deleted`)
  }

  const editedName =
    formTarget.mode === "add" ? undefined : formTarget.instance.name

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Instances"
        actions={
          <>
            <Button
              variant="outline"
              disabled={anySyncing || instances.every(isSkippedBySyncAll)}
              onClick={() => startSync()}
            >
              <SyncLabel syncing={anySyncing} idle="Sync all" />
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add instance
            </Button>
          </>
        }
      />

      <FilesUnreadable files={unreadableFiles(diagnostics.data?.diagnostics)} />
      {unknownName && (
        <ProblemListAlert
          title="Instance not found"
          severity="warning"
          problems={[
            {
              id: unknownName,
              subject: unknownName,
              message: "It may have been renamed or deleted.",
            },
          ]}
          onDismiss={() => props.onOpenInstanceChange(undefined)}
        />
      )}
      <SyncProblems
        problems={syncProblems}
        onDismiss={() => setSyncProblems(new Map())}
      />
      {list.isError && (
        <LoadFailedAlert
          title="Cannot load instances"
          reason={errorMessage(list.error)}
          retrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      )}
      {list.isSuccess && instances.length === 0 && (
        <NoInstances onAdd={() => setAdding(true)} />
      )}
      {(loading || instances.length > 0) && (
        // Columns follow the width beside the sidebar, not the screen: a column appears only when
        // each card still fits its footer buttons in one row (about 16rem per card)
        <div className="@container">
          <div
            className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3"
            aria-busy={loading}
          >
            {loading ? (
              <LoadingCards />
            ) : (
              instances.map((i) => (
                <InstanceCard
                  key={i.name}
                  instance={i}
                  syncing={isBusy(i)}
                  onSync={() => startSync([i.name])}
                  onOpen={() => props.onOpenInstanceChange(i.name)}
                  onDelete={() => {
                    setDeleteName(i.name)
                    setDeleteOpen(true)
                  }}
                />
              ))
            )}
          </div>
        </div>
      )}

      <InstanceFormSheet
        open={openTarget !== undefined}
        onOpenChange={(open) => !open && closePanel()}
        target={formTarget}
        takenNames={instances
          .map((i) => i.name)
          .filter((n) => n !== editedName)}
        onSaved={saved}
      />
      <DeleteInstanceDialog
        name={deleteName}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        remove={(name) => instancesDelete(name)}
        onDeleted={deleted}
      />
    </div>
  )
}
