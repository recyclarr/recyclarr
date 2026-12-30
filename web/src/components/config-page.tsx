import type { ReactNode } from "react"

import { cn } from "cn"

import type { SupportedServices } from "@/api/generated/recyclarr"
import { SERVICE_NAMES, serviceLabel } from "@/lib/instance-display"

import { YAML_LABEL } from "./label-tag"
import { ROW_SURFACE } from "./list-row"
import { MessageAlert } from "./message-alert"
import { PageHeader, type PageFact } from "./page-header"
import { Skeleton } from "./ui/skeleton"

/**
 * The instance a configuration page belongs to. `file` is the YAML file it comes from, which makes
 * the page read-only. `version` is absent until Recyclarr has read it from the service.
 */
export type ConfigInstance = {
  name: string
  service: SupportedServices
  version?: string
  file?: string
}

type Retry = { reason: string; onRetry: () => void; retrying?: boolean }

/** Data that a page asks the server for. */
export type PageData<T> =
  | { state: "loading" }
  | ({ state: "failed" } & Retry)
  | { state: "ready"; value: T }

/**
 * A configuration page's data. `neverConnected` locks the page: which settings it shows depends on
 * the service's version, which Recyclarr has not read yet.
 */
export type ConfigData<T> = PageData<T> | ({ state: "neverConnected" } & Retry)

function instanceFacts(instance: ConfigInstance): PageFact[] {
  return [
    { text: instance.name },
    { text: serviceLabel(instance.service, instance.version) },
    ...(instance.file ? [{ text: instance.file }] : []),
  ]
}

function Loading() {
  return (
    <div className="flex flex-col gap-2" aria-busy>
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className={cn(ROW_SURFACE, "flex flex-col gap-1 p-4")}
          aria-hidden
        >
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
      ))}
    </div>
  )
}

/**
 * What shows under a page's header for its data: placeholders while it loads, the reason nothing
 * shows with Try again, or `children`, which gets the loaded value. `subject` names the data in
 * "Cannot load Custom Formats".
 */
export function PageContent<T>(props: {
  subject: string
  data: PageData<T>
  children: (value: T) => ReactNode
}) {
  const { data } = props
  if (data.state === "loading") return <Loading />
  if (data.state === "ready") return props.children(data.value)
  return (
    <MessageAlert
      title={`Cannot load ${props.subject}`}
      messages={[data.reason]}
      onRetry={data.onRetry}
      retrying={data.retrying}
    />
  )
}

/**
 * The frame of a page that edits one section of an instance's configuration, such as Custom
 * Formats: the header names the instance, and the page's data decides between placeholders, the
 * reason nothing shows with Try again, and `children`, which gets the loaded value. A YAML
 * instance carries the YAML tag and its file name.
 */
export function ConfigPage<T>(props: {
  title: string
  description?: string
  instance: ConfigInstance
  data: ConfigData<T>
  /** Main actions of the page, shown once its data has loaded. */
  actions?: ReactNode
  children: (value: T) => ReactNode
}) {
  const { data, instance } = props
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={props.title}
        description={props.description}
        label={instance.file ? YAML_LABEL : undefined}
        facts={instanceFacts(instance)}
        actions={data.state === "ready" && props.actions}
      />
      {data.state === "neverConnected" ? (
        <MessageAlert
          title={`Cannot connect to ${instance.name}`}
          messages={[
            data.reason,
            `These settings depend on the ${SERVICE_NAMES[instance.service]} version.`,
          ]}
          onRetry={data.onRetry}
          retrying={data.retrying}
        />
      ) : (
        <PageContent subject={props.title} data={data}>
          {props.children}
        </PageContent>
      )}
    </div>
  )
}
