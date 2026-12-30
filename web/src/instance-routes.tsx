import { getRouteApi } from "@tanstack/react-router"
import { toast } from "sonner"

import type {
  InstanceConfigurationResponse,
  InstanceResponse,
} from "@/api/generated/recyclarr"
import { useInstanceList } from "@/api/use-instance-list"
import { useRefreshInstances } from "@/api/use-refresh-instances"
import type { ConfigData } from "@/components/config-page"
import { useInstanceConfig } from "@/hooks/use-instance-config"
import { useLiveInstance } from "@/hooks/use-live-instance"
import { useSyncReports } from "@/hooks/use-sync-reports"
import { AddInstancePage } from "@/pages/instance-general/add-instance-page"
import { InstanceGeneralPage } from "@/pages/instance-general/instance-general-page"
import {
  InstancePage,
  type ConfigSummary,
  type InstanceView,
} from "@/pages/instance-page"

const instancesApi = getRouteApi("/app/instances")
const instanceApi = getRouteApi("/app/instances/$name")
const generalApi = getRouteApi("/app/instances/$name/general")

/**
 * Leads on after a save or delete. The form still counts as unsaved while it reports the save, and
 * Back must not return to an address that no longer has an item.
 */
const LEAVE = { replace: true, ignoreBlocker: true } as const

export function AddInstanceRoute() {
  const navigate = instancesApi.useNavigate()
  const refresh = useRefreshInstances()
  const list = useInstanceList()
  return (
    <AddInstancePage
      takenNames={(list.data?.instances ?? []).map((i) => i.name)}
      onSaved={({ name }) => {
        toast.success(`${name}: saved`)
        refresh()
        void navigate({ to: "/instances/$name", params: { name }, ...LEAVE })
      }}
    />
  )
}

export function InstanceRoute() {
  const { name } = instanceApi.useParams()
  // Another instance starts without the sync problems reported for this one
  return <OpenInstance key={name} name={name} />
}

/** The rows show at once; the lines about the configuration follow when it has loaded. */
function summaryOf({
  defaultQualitySizes,
  mediaManagement,
  ...configuration
}: InstanceConfigurationResponse): ConfigSummary {
  return {
    qualityProfiles: configuration.qualityProfiles.length,
    customFormats: configuration.customFormats.length,
    qualitySizes: defaultQualitySizes?.name,
    naming: mediaManagement.naming.some((n) => typeof n.value === "string"),
    propersAndRepacks: Boolean(mediaManagement.propersAndRepacks),
  }
}

function OpenInstance({ name }: { name: string }) {
  const navigate = instanceApi.useNavigate()
  const refresh = useRefreshInstances()
  const sync = useSyncReports()
  const { live, config } = useInstanceConfig(name)
  const instance = live.state === "ready" ? live.value.instance : undefined
  const data: ConfigData<InstanceView> =
    live.state === "ready" && config.state === "ready"
      ? {
          state: "ready",
          value: {
            ...live.value,
            summary: summaryOf(config.value.configuration),
          },
        }
      : live
  return (
    <InstancePage
      name={instance?.name ?? name}
      data={data}
      syncing={instance !== undefined && sync.isBusy(instance)}
      syncProblems={sync.problemsAlert}
      onSync={() => sync.start([instance?.name ?? name])}
      onDeleted={() => {
        void navigate({ to: "/instances", ...LEAVE }).then(refresh)
      }}
    />
  )
}

export function InstanceGeneralRoute() {
  const { name } = generalApi.useParams()
  const navigate = generalApi.useNavigate()
  const refresh = useRefreshInstances()
  const list = useInstanceList()
  const instances = list.data?.instances ?? []
  const data = useLiveInstance(name, instances)
  const current = data.state === "ready" ? data.value.instance.name : name

  function saved(instance: InstanceResponse) {
    refresh()
    if (instance.name === current) return
    void navigate({
      to: "/instances/$name/general",
      params: { name: instance.name },
      ...LEAVE,
    })
  }

  return (
    // The form holds what the user typed, which belongs to one instance
    <InstanceGeneralPage
      key={name}
      name={current}
      data={data}
      takenNames={instances.map((i) => i.name).filter((n) => n !== current)}
      onSaved={saved}
    />
  )
}
