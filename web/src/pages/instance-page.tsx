import type { ComponentProps } from "react"

import {
  instancesDelete,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import { PageContent, type ConfigData } from "@/components/config-page"
import { DeleteButton } from "@/components/delete-button"
import { InstanceDisabledBadge } from "@/components/instance-disabled-badge"
import { InstanceStatusBadge } from "@/components/instance-status-badge"
import { YAML_LABEL } from "@/components/label-tag"
import { ListRow, ListRowLink, RowList } from "@/components/list-row"
import { MessageAlert } from "@/components/message-alert"
import { OutcomeIcon } from "@/components/outcome-icon"
import { PageHeader, type PageFact } from "@/components/page-header"
import { SyncLabel } from "@/components/sync-label"
import { Button } from "@/components/ui/button"
import type { LiveInstance } from "@/lib/config-instance"
import {
  deleteInstanceResult,
  instanceStatus,
  isNotSyncing,
  serviceLabel,
} from "@/lib/instance-display"
import { instanceProblemAlert } from "@/lib/instance-problem-alert"
import { instancePages, type InstancePagePath } from "@/navigation"

/** What each part of the instance's configuration holds, for the lines of its rows. */
export type ConfigSummary = {
  qualityProfiles: number
  customFormats: number
  /** The name of the instance's own sizes, such as "movie". */
  qualitySizes?: string
  naming: boolean
  propersAndRepacks: boolean
}

/** An instance and, once loaded, a summary of its configuration. */
export type InstanceView = LiveInstance & { summary?: ConfigSummary }

const counted = (count: number, one: string) =>
  count === 0 ? "None" : `${count} ${one}${count === 1 ? "" : "s"}`

function mediaManagementLine(summary: ConfigSummary) {
  const managed = [
    summary.naming && "Naming",
    summary.propersAndRepacks && "Propers and repacks",
  ].filter(Boolean)
  return managed.length > 0 ? managed.join(" · ") : "Not managed"
}

function pageLines({
  instance,
  summary,
}: InstanceView): Partial<Record<InstancePagePath, string>> {
  const general = { general: instance.baseUrl ?? undefined }
  if (!summary) return general
  return {
    ...general,
    "quality-profiles": counted(summary.qualityProfiles, "profile"),
    "custom-formats": counted(summary.customFormats, "custom format"),
    "quality-sizes": summary.qualitySizes ?? "Not managed",
    "media-management": mediaManagementLine(summary),
  }
}

function facts({ instance, version }: InstanceView): PageFact[] {
  return [
    { text: serviceLabel(instance.service, version) },
    ...(instance.file ? [{ text: instance.file }] : []),
  ]
}

/** The instance's status; the row links to the last sync's results once there is one. */
function StatusRow(props: { instance: InstanceResponse; syncing: boolean }) {
  const { instance } = props
  const { lastSync } = instance
  const status = instanceStatus(instance, props.syncing)
  const content = {
    name: "Status",
    status: (
      <>
        <InstanceStatusBadge kind={status.kind} />
        <OutcomeIcon outcomes={lastSync?.outcomeCounts} />
        <InstanceDisabledBadge enabled={instance.enabled} />
      </>
    ),
    line: status.line,
  }
  if (!lastSync) return <ListRow {...content} aligned />
  return (
    <ListRowLink
      to="/syncs/$jobId"
      params={{ jobId: lastSync.jobId }}
      search={{ instance: instance.name }}
      {...content}
    />
  )
}

function Loaded(props: { view: InstanceView; syncing: boolean }) {
  const { instance } = props.view
  const lines = pageLines(props.view)
  // Without a usable configuration there is nothing to show but the connection settings
  const pages = instancePages(instance.name).filter(
    (page) => page.path === "general" || !isNotSyncing(instance)
  )
  return (
    <>
      <MessageAlert {...instanceProblemAlert(instance)} />
      <RowList label="Status">
        <li>
          <StatusRow instance={instance} syncing={props.syncing} />
        </li>
      </RowList>
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-semibold">Configuration</h2>
        <RowList label="Configuration">
          {pages.map((page) => (
            <li key={page.path}>
              <ListRowLink
                to={page.href}
                name={page.title}
                line={lines[page.path]}
              />
            </li>
          ))}
        </RowList>
      </section>
    </>
  )
}

/**
 * One instance: whether it syncs, when it last did, and what each part of its configuration holds,
 * with a row that opens each part. Errors in its configuration show at the top; an instance that
 * syncs skip because of them has only its General page. Sync now works for a disabled instance
 * too, since it names the instance. Only an instance added in the web UI can be deleted; a YAML
 * instance goes when the user removes it from its file.
 */
export function InstancePage(props: {
  name: string
  data: ConfigData<InstanceView>
  /** Whether a sync that includes the instance waits or runs. */
  syncing: boolean
  /** The syncs that did not succeed while the page is open. */
  syncProblems?: ComponentProps<typeof MessageAlert>
  onSync: () => void
  onDeleted: () => void
}) {
  const { data, syncing } = props
  const view = data.state === "ready" ? data.value : undefined
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={props.name}
        service={data.state === "loading" ? "loading" : view?.instance.service}
        label={view?.instance.file ? YAML_LABEL : undefined}
        facts={
          view
            ? facts(view)
            : data.state === "loading"
              ? [{ loading: true }]
              : []
        }
        actions={
          <>
            {view?.instance.source === "api" && (
              <DeleteButton
                kind="instance"
                name={props.name}
                result={deleteInstanceResult(view.instance.service)}
                remove={() => instancesDelete(props.name)}
                onDeleted={props.onDeleted}
              />
            )}
            <Button
              disabled={syncing || !view || isNotSyncing(view.instance)}
              onClick={props.onSync}
            >
              <SyncLabel syncing={syncing} idle="Sync now" />
            </Button>
          </>
        }
      />
      {props.syncProblems && <MessageAlert {...props.syncProblems} />}
      <PageContent subject={props.name} data={data}>
        {(value) => <Loaded view={value} syncing={syncing} />}
      </PageContent>
    </div>
  )
}
