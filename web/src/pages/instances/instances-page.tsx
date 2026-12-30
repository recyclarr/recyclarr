import { Link } from "@tanstack/react-router"
import { Eye, Pencil, Plus } from "lucide-react"

import {
  useDiagnosticsList,
  type ConfigFileErrorDiagnosticData,
  type DiagnosticResponse,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import { providerDataWait } from "@/api/provider-data"
import { InstanceDisabledBadge } from "@/components/instance-disabled-badge"
import { InstanceStatusBadge } from "@/components/instance-status-badge"
import { LabelTag, YAML_LABEL } from "@/components/label-tag"
import { MessageAlert } from "@/components/message-alert"
import { PageHeader } from "@/components/page-header"
import { ProviderDataLoading } from "@/components/provider-data-loading"
import { ServiceLogo } from "@/components/service-logo"
import { SyncLabel } from "@/components/sync-label"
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
import { useSyncReports } from "@/hooks/use-sync-reports"
import {
  errorMessage,
  instanceStatus,
  isNotSyncing,
  isSkippedBySyncAll,
  serviceLabel,
} from "@/lib/instance-display"
import { providerDataAlert } from "@/lib/provider-data-alert"

/**
 * One instance: its name, service, status badge, and a Disabled badge under the status when it is
 * turned off. The card carries no status details; the instance's page and the sync results show
 * them. A YAML instance is read-only here: it shows a "YAML" badge with its file, and the link to
 * its page says View instead of Edit. An instance that syncs skip cannot start a sync, and neither
 * can one that a waiting or running sync already includes. A disabled instance can: Sync now names
 * it.
 */
function InstanceCard(props: {
  instance: InstanceResponse
  syncing: boolean
  onSync: () => void
}) {
  const { instance, syncing } = props
  const fromYaml = instance.source === "yaml"
  const status = instanceStatus(instance, syncing)

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-3">
          <ServiceLogo service={instance.service} />
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle title={instance.name} className="truncate">
              {instance.name}
            </CardTitle>
            <CardDescription>
              {serviceLabel(
                instance.service,
                instance.lastSync?.serviceVersion
              )}
            </CardDescription>
          </div>
        </div>
        {/* gap-1 keeps two badges within the name and service lines, so cards keep one height */}
        <CardAction className="flex flex-col items-end gap-1">
          <InstanceStatusBadge kind={status.kind} />
          <InstanceDisabledBadge enabled={instance.enabled} />
        </CardAction>
      </CardHeader>
      {/* Always rendered and one badge tall, so cards with and without a file share one shape */}
      <CardContent className="min-h-6 text-sm text-muted-foreground">
        {fromYaml && (
          <span className="flex min-w-0 items-center gap-2">
            <LabelTag label={YAML_LABEL} />
            <span
              title={instance.file ?? undefined}
              className="min-w-0 truncate"
            >
              {instance.file}
            </span>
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
        <Button asChild variant="outline" size="sm">
          <Link
            to="/instances/$name"
            params={{ name: instance.name }}
            aria-label={`${fromYaml ? "View" : "Edit"} ${instance.name}`}
          >
            {fromYaml ? <Eye /> : <Pencil />} {fromYaml ? "View" : "Edit"}
          </Link>
        </Button>
      </CardFooter>
    </Card>
  )
}

function LoadingCards() {
  return [0, 1, 2].map((i) => (
    <Card key={i} aria-hidden>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-48" />
      </CardContent>
      <CardFooter className="gap-2">
        <Skeleton className="h-(--control-sm) w-24" />
        <Skeleton className="h-(--control-sm) w-16" />
      </CardFooter>
    </Card>
  ))
}

/** The YAML files the server cannot read, from its `configFileUnreadable` diagnostics. */
function unreadableFiles(diagnostics: DiagnosticResponse[] = []) {
  return diagnostics
    .filter((d) => d.code === "configFileUnreadable")
    .map((d) => ({
      id: d.id,
      links: d.links,
      ...(d.data as ConfigFileErrorDiagnosticData),
    }))
}

/** One alert for every unreadable file. */
function FilesUnreadable(props: { files: ReturnType<typeof unreadableFiles> }) {
  const count = props.files.length
  return (
    <MessageAlert
      title={
        count === 1
          ? "Cannot read a configuration file"
          : `Cannot read ${count} configuration files`
      }
      messages={props.files.map((f) => ({
        id: f.id,
        subject: f.file ?? "All configuration files",
        message: f.error,
        docs: f.links,
      }))}
    />
  )
}

function AddInstanceLink() {
  return (
    <Button asChild>
      <Link to="/instances" search={{ add: true }}>
        <Plus /> Add instance
      </Link>
    </Button>
  )
}

function NoInstances() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No instances yet</CardTitle>
        <CardDescription>
          Add a Sonarr or Radarr server to start syncing.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <AddInstanceLink />
      </CardFooter>
    </Card>
  )
}

/**
 * Lists every Sonarr and Radarr instance the server knows, from YAML files and from the API, and
 * starts syncs. Each card links to its instance's page, where an API instance is edited and
 * deleted. Unreadable YAML files show as alerts above the list. Every sync the server runs,
 * whatever started it, shows on its cards, and its result shows when it ends: a pop-up for
 * instances that synced, and an alert line for each that did not, kept until a later sync of that
 * instance succeeds or the user dismisses the alert.
 */
export function InstancesPage() {
  const sync = useSyncReports()
  const { list, isBusy } = sync
  const diagnostics = useDiagnosticsList()

  const instances = list.data?.instances ?? []
  const wait = providerDataWait(list)
  const loading = list.isPending && !wait
  const anySyncing = instances.some(isBusy)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Instances"
        actions={
          <>
            <Button
              variant="outline"
              disabled={anySyncing || instances.every(isSkippedBySyncAll)}
              onClick={() => sync.start()}
            >
              <SyncLabel syncing={anySyncing} idle="Sync all" />
            </Button>
            {wait === undefined ? (
              <AddInstanceLink />
            ) : (
              <Button disabled>
                <Plus /> Add instance
              </Button>
            )}
          </>
        }
      />

      <FilesUnreadable files={unreadableFiles(diagnostics.data?.diagnostics)} />
      <MessageAlert {...sync.problemsAlert} />
      {wait === "unavailable" && (
        <MessageAlert {...providerDataAlert(list.failureReason, "instances")} />
      )}
      {wait === "loading" && <ProviderDataLoading />}
      {list.isError && (
        <MessageAlert
          title="Cannot load instances"
          messages={[errorMessage(list.error)]}
          retrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      )}
      {list.isSuccess && instances.length === 0 && <NoInstances />}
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
                  onSync={() => sync.start([i.name])}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
