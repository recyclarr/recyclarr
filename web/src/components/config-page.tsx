import type { ReactNode } from "react"

import { cn } from "cn"

import type { SupportedServices } from "@/api/generated/recyclarr"
import { SERVICE_NAMES } from "@/lib/instance-display"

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

/**
 * A configuration page's data. `neverConnected` locks the page: which settings it shows depends on
 * the service's version, which Recyclarr has not read yet.
 */
export type ConfigData<T> =
  | { state: "loading" }
  | ({ state: "failed" } & Retry)
  | ({ state: "neverConnected" } & Retry)
  | { state: "ready"; value: T }

function instanceFacts(instance: ConfigInstance): PageFact[] {
  const service = SERVICE_NAMES[instance.service]
  return [
    { text: instance.name },
    { text: instance.version ? `${service} v${instance.version}` : service },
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
      {data.state === "loading" && <Loading />}
      {data.state === "failed" && (
        <MessageAlert
          title={`Cannot load ${props.title}`}
          messages={[data.reason]}
          onRetry={data.onRetry}
          retrying={data.retrying}
        />
      )}
      {data.state === "neverConnected" && (
        <MessageAlert
          title={`Cannot connect to ${instance.name}`}
          messages={[
            data.reason,
            `These settings depend on the ${SERVICE_NAMES[instance.service]} version.`,
          ]}
          onRetry={data.onRetry}
          retrying={data.retrying}
        />
      )}
      {data.state === "ready" && props.children(data.value)}
    </div>
  )
}
