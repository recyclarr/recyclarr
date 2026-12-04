import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  CircleAlert,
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
import { ProblemListAlert } from "@/components/problem-list-alert"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
  healthOf,
  isNotSyncing,
  problemEffect,
  SERVICE_NAMES,
  timeAgo,
} from "./instance-display"
import { ALL_INSTANCES, type SyncOutcome } from "./sync-outcome"
import { useSyncTracking } from "./use-sync-tracking"

/** "Has errors" while the latest settings have errors, otherwise health from the last sync. */
function StatusBadge({ instance }: { instance: InstanceResponse }) {
  if (problemEffect(instance)) {
    return <Badge variant="destructive">Has errors</Badge>
  }
  const health = healthOf(instance.lastSync)
  if (!health) return null
  return (
    <Badge variant={health.failed ? "destructive" : "outline"}>
      {health.label}
    </Badge>
  )
}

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

/** The effect and error count of a problem, or when the instance last synced. */
function StatusLines(props: { instance: InstanceResponse; action: string }) {
  const { instance } = props
  const effect = problemEffect(instance)
  if (!effect) {
    return instance.lastSync
      ? `Last sync ${timeAgo(instance.lastSync.finishedAt)}`
      : "Never synced"
  }
  const count = instance.errors.length
  return (
    <>
      <span>{effect}</span>
      <span className="text-destructive">
        {count === 1 ? "1 error" : `${count} errors`}: open {props.action} to
        see {count === 1 ? "it" : "them"}.
      </span>
    </>
  )
}

/**
 * One instance. A YAML instance is read-only here: it shows a "YAML" badge with its file, opens
 * the panel in view mode, and its delete button is disabled but still explains why in its
 * tooltip. An instance that syncs skip cannot start a sync, and neither can one that a waiting or
 * running sync already includes.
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{instance.name}</CardTitle>
        <CardDescription>
          {version ? `${service} v${version}` : service}
        </CardDescription>
        <CardAction>
          <StatusBadge instance={instance} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        {fromYaml && (
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant="outline">
              <Lock /> YAML
            </Badge>
            <span className="wrap-anywhere">{instance.file}</span>
          </span>
        )}
        <StatusLines instance={instance} action={fromYaml ? "View" : "Edit"} />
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

function LoadFailed(props: {
  reason: string
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>Cannot load instances</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        {props.reason}
        <Button
          variant="outline"
          size="sm"
          disabled={props.retrying}
          onClick={props.onRetry}
        >
          {props.retrying ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <RefreshCw />
          )}
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  )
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

/** One alert line for each instance whose latest sync, or refused start, did not sync. */
function SyncProblems(props: {
  problems: ReadonlyMap<string, string>
  onDismiss: () => void
}) {
  const problems = [...props.problems].map(([name, reason]) => ({
    id: name,
    subject: name,
    message: reason,
  }))
  return (
    <ProblemListAlert
      title={
        problems.length === 1
          ? `${problems[0].subject} did not sync`
          : "Some instances did not sync"
      }
      problems={problems}
      onDismiss={props.onDismiss}
    />
  )
}

/**
 * Lists every Sonarr and Radarr instance the server knows, from YAML files and from the API, with
 * add, edit, and delete for API instances, and starts syncs. Unreadable YAML files show as alerts
 * above the list. Every sync the server runs, whatever started it, shows on its cards, and its
 * result shows when it ends: a pop-up for instances that synced, and an alert line for each that
 * did not, kept until a later sync of that instance succeeds or the user dismisses the alert.
 */
export function InstancesPage() {
  const queryClient = useQueryClient()
  const [syncProblems, setSyncProblems] = useState<ReadonlyMap<string, string>>(
    new Map()
  )
  const { list, start, isBusy } = useSyncTracking(showOutcomes)
  const diagnostics = useDiagnosticsList()
  const [formTarget, setFormTarget] = useState<FormTarget>({ mode: "add" })
  const [formOpen, setFormOpen] = useState(false)
  const [deleteName, setDeleteName] = useState("")
  const [deleteOpen, setDeleteOpen] = useState(false)

  const instances = list.data?.instances ?? []
  const loading = list.isPending
  const anySyncing = instances.some(isBusy)

  function showOutcomes(outcomes: SyncOutcome[]) {
    const synced = outcomes.filter((o) => o.synced).map((o) => o.name)
    if (synced.length === 1) toast.success(`${synced[0]}: synced`)
    if (synced.length > 1) toast.success(`${synced.length} instances synced`)
    setSyncProblems((current) => {
      const next = new Map(current)
      for (const o of outcomes) {
        if (o.synced) next.delete(o.name)
        else next.set(o.name, o.reason)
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

  function openForm(target: FormTarget) {
    setFormTarget(target)
    setFormOpen(true)
  }

  function saved(instance: InstanceResponse) {
    refresh()
    setFormOpen(false)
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Instances</h1>
          <p className="text-muted-foreground">
            Sonarr and Radarr servers that Recyclarr syncs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={anySyncing || instances.every(isNotSyncing)}
            onClick={() => startSync()}
          >
            <SyncLabel syncing={anySyncing} idle="Sync all" />
          </Button>
          <Button onClick={() => openForm({ mode: "add" })}>
            <Plus /> Add instance
          </Button>
        </div>
      </div>

      <FilesUnreadable files={unreadableFiles(diagnostics.data?.diagnostics)} />
      <SyncProblems
        problems={syncProblems}
        onDismiss={() => setSyncProblems(new Map())}
      />
      {list.isError && (
        <LoadFailed
          reason={errorMessage(list.error)}
          retrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      )}
      {list.isSuccess && instances.length === 0 && (
        <NoInstances onAdd={() => openForm({ mode: "add" })} />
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
                  onOpen={() =>
                    openForm({
                      mode: i.source === "yaml" ? "view" : "edit",
                      instance: i,
                    })
                  }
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
        open={formOpen}
        onOpenChange={setFormOpen}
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
