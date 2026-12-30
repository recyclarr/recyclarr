import type { ComponentProps, ReactNode } from "react"

import { cn } from "cn"

import type { SupportedServices } from "@/api/generated/recyclarr"
import { serviceLabel } from "@/lib/instance-display"
import { providerDataAlert } from "@/lib/provider-data-alert"

import { YAML_LABEL } from "./label-tag"
import { ROW_SURFACE } from "./list-row"
import { MessageAlert } from "./message-alert"
import { PageHeader, type PageFact } from "./page-header"
import { ProviderDataLoading } from "./provider-data-loading"
import { Skeleton } from "./ui/skeleton"

/**
 * The instance a configuration page belongs to. `file` is the YAML file it comes from. `version`
 * is absent when Recyclarr could not read it from the service. With `readOnly`, the page locks its
 * controls and leaves out the buttons that change something. `problem` holds the errors of a
 * configuration that Recyclarr does not use, which show above the settings that syncs use instead.
 */
export type ConfigInstance = {
  name: string
  service: SupportedServices
  version?: string
  file?: string
  readOnly?: boolean
  problem?: ComponentProps<typeof MessageAlert>
}

/** Why something cannot show, and how to ask again. */
export type Retry = { reason: string; onRetry: () => void; retrying?: boolean }

/**
 * The data of an instance's page. `providerDataLoading` and `providerDataUnavailable`: the server
 * still loads the guide, or could not download it, and tries again by itself. `none`: the instance
 * has no usable configuration, and its `problem` says why.
 */
export type ConfigData<T> =
  | { state: "loading" }
  | { state: "providerDataLoading" }
  | { state: "providerDataUnavailable"; error: unknown }
  | ({ state: "failed" } & Retry)
  | { state: "none" }
  | { state: "ready"; value: T }

/** An instance whose name is known from the page's address, before the rest has loaded. */
type NamedInstance = Pick<ConfigInstance, "name"> & Partial<ConfigInstance>

function instanceFacts(instance: NamedInstance, loading: boolean): PageFact[] {
  if (!instance.service) {
    return [
      { text: instance.name },
      ...(loading ? [{ loading: true } as const] : []),
    ]
  }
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
  data: ConfigData<T>
  children: (value: T) => ReactNode
}) {
  const { data, subject } = props
  switch (data.state) {
    case "loading":
      return <Loading />
    case "providerDataLoading":
      return <ProviderDataLoading />
    case "providerDataUnavailable":
      return <MessageAlert {...providerDataAlert(data.error, subject)} />
    case "failed":
      return (
        <MessageAlert
          title={`Cannot load ${subject}`}
          messages={[data.reason]}
          onRetry={data.onRetry}
          retrying={data.retrying}
        />
      )
    case "none":
      return null
    case "ready":
      return props.children(data.value)
  }
}

/** Why the user cannot change the page, which its locked controls alone do not say. */
function ReadOnlyNotice({ file }: { file?: string }) {
  return (
    <MessageAlert
      standing
      severity="info"
      title="Read-only"
      messages={[
        file
          ? `Edit ${file} on the server to change this page.`
          : "You cannot change these settings here yet.",
      ]}
    />
  )
}

/**
 * The frame of a page that shows one section of an instance's configuration, such as Custom
 * Formats: the header names the instance, and the page's data decides between placeholders, the
 * reason nothing shows with Try again, and `children`, which gets the loaded value. A YAML
 * instance carries the YAML tag and its file name. A read-only page says why above its content.
 */
export function ConfigPage<T>(props: {
  title: string
  description?: string
  instance: NamedInstance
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
        facts={instanceFacts(instance, data.state === "loading")}
        actions={data.state === "ready" && props.actions}
      />
      {instance.problem && <MessageAlert {...instance.problem} />}
      {instance.readOnly && data.state === "ready" && (
        <ReadOnlyNotice file={instance.file} />
      )}
      <PageContent subject={props.title} data={data}>
        {props.children}
      </PageContent>
    </div>
  )
}
