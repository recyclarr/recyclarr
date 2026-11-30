import { useCallback, useEffect, useState } from "react"
import {
  CircleAlert,
  Eye,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"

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
  createSampleBackend,
  SERVICE_NAMES,
  type Instance,
  type InstancesBackend,
} from "./instances-backend"

const sampleBackend = createSampleBackend()

type LoadState =
  | { status: "loading" }
  | { status: "failed"; reason: string }
  | { status: "loaded"; instances: Instance[] }

function HealthBadge({ healthy }: { healthy?: boolean }) {
  if (healthy === undefined) return null
  return healthy ? (
    <Badge variant="outline">Healthy</Badge>
  ) : (
    <Badge variant="destructive">Unreachable</Badge>
  )
}

/**
 * One instance. A YAML instance is read-only here: it shows a "YAML" badge, opens the panel in
 * view mode, and its delete button is disabled but still explains why in its tooltip.
 */
function InstanceCard(props: {
  instance: Instance
  onOpen: () => void
  onDelete: () => void
}) {
  const { instance } = props
  const service = SERVICE_NAMES[instance.service]
  const fromYaml = instance.source === "yaml"
  const deleteLabel = `Delete ${instance.name}`

  return (
    <Card>
      <CardHeader>
        <CardTitle>{instance.name}</CardTitle>
        <CardDescription>
          {instance.version ? `${service} ${instance.version}` : service}
        </CardDescription>
        <CardAction>
          <HealthBadge healthy={instance.healthy} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        {fromYaml && (
          <Badge variant="outline">
            <Lock /> YAML
          </Badge>
        )}
        {instance.lastSync ? `Last sync ${instance.lastSync}` : "Never synced"}
      </CardContent>
      {/* mt-auto lines up the footers of cards that the grid stretches to one height */}
      <CardFooter className="mt-auto gap-2">
        <Button variant="outline" size="sm">
          <RefreshCw /> Sync now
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

function LoadFailed(props: { reason: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>Cannot load instances</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        {props.reason}
        <Button variant="outline" size="sm" onClick={props.onRetry}>
          <RefreshCw /> Try again
        </Button>
      </AlertDescription>
    </Alert>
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

/**
 * Lists the configured Sonarr and Radarr instances, with add, edit, and delete. `backend` is
 * where instances are read and written; it defaults to sample data until the server has an
 * instance API.
 */
export function InstancesPage({
  backend = sampleBackend,
}: {
  backend?: InstancesBackend
}) {
  const [load, setLoad] = useState<LoadState>({ status: "loading" })
  const [formTarget, setFormTarget] = useState<FormTarget>({ mode: "add" })
  const [formOpen, setFormOpen] = useState(false)
  const [deleteName, setDeleteName] = useState("")
  const [deleteOpen, setDeleteOpen] = useState(false)

  const fetchInstances = useCallback(() => {
    backend.load().then(
      (instances) => setLoad({ status: "loaded", instances }),
      (error: Error) => setLoad({ status: "failed", reason: error.message })
    )
  }, [backend])

  useEffect(fetchInstances, [fetchInstances])

  function retryLoad() {
    setLoad({ status: "loading" })
    fetchInstances()
  }

  const instances = load.status === "loaded" ? load.instances : []

  function openForm(target: FormTarget) {
    setFormTarget(target)
    setFormOpen(true)
  }

  function saved(originalName: string | undefined, instance: Instance) {
    setLoad({
      status: "loaded",
      instances:
        originalName === undefined
          ? [...instances, instance]
          : instances.map((i) => (i.name === originalName ? instance : i)),
    })
    setFormOpen(false)
    toast.success(`${instance.name}: saved`)
  }

  function deleted(name: string) {
    setLoad({
      status: "loaded",
      instances: instances.filter((i) => i.name !== name),
    })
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
          <Button variant="outline" disabled={instances.length === 0}>
            <RefreshCw /> Sync all
          </Button>
          <Button onClick={() => openForm({ mode: "add" })}>
            <Plus /> Add instance
          </Button>
        </div>
      </div>

      {load.status === "failed" && (
        <LoadFailed reason={load.reason} onRetry={retryLoad} />
      )}
      {load.status === "loaded" && instances.length === 0 && (
        <NoInstances onAdd={() => openForm({ mode: "add" })} />
      )}
      {(load.status === "loading" || instances.length > 0) && (
        // Columns follow the width beside the sidebar, not the screen: a column appears only when
        // each card still fits its footer buttons in one row (about 16rem per card)
        <div className="@container">
          <div
            className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3"
            aria-busy={load.status === "loading"}
          >
            {load.status === "loading" ? (
              <LoadingCards />
            ) : (
              instances.map((i) => (
                <InstanceCard
                  key={i.name}
                  instance={i}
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
        backend={backend}
        onSaved={saved}
      />
      <DeleteInstanceDialog
        name={deleteName}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        remove={(name) => backend.remove(name)}
        onDeleted={deleted}
      />
    </div>
  )
}
