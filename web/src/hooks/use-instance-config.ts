import { useCallback, useEffect } from "react"
import { useIsFetching, useQueryClient } from "@tanstack/react-query"

import {
  getInstancesConfigurationGetQueryKey,
  getInstancesGetQueryKey,
  useInstancesConfigurationGet,
  useInstancesConfigurationQualitySizesList,
  type InstanceConfigurationResponse,
  type InstanceQualitySizesResponse,
} from "@/api/generated/recyclarr"
import { useInstanceList } from "@/api/use-instance-list"
import type { ConfigData } from "@/components/config-page"
import type { LiveInstance } from "@/lib/config-instance"
import { isNotSyncing } from "@/lib/instance-display"
import { queryData } from "@/lib/query-data"

import { useLiveInstance } from "./use-live-instance"

/** What syncs use for an instance, with the values of the quality sizes it refers to. */
export type InstanceConfig = {
  configuration: InstanceConfigurationResponse
  qualitySizes: InstanceQualitySizesResponse[]
}

/**
 * An instance and its configuration, which every page of the instance reads from the same two
 * requests. The configuration is `none` for an instance that syncs leave out, since it has no
 * usable one.
 */
export function useInstanceConfig(name: string): {
  live: ConfigData<LiveInstance>
  config: ConfigData<InstanceConfig>
} {
  const list = useInstanceList()
  const live = useLiveInstance(name, list.data?.instances)
  const configurationQuery = useInstancesConfigurationGet(name)
  const sizesQuery = useInstancesConfigurationQualitySizesList(name)
  const configuration = queryData(configurationQuery)
  const sizes = queryData(sizesQuery)

  if (live.state === "ready" && isNotSyncing(live.value.instance)) {
    return { live, config: { state: "none" } }
  }
  if (configuration.state !== "ready") return { live, config: configuration }
  if (sizes.state !== "ready") return { live, config: sizes }
  return {
    live,
    config: {
      state: "ready",
      value: {
        configuration: configuration.value,
        qualitySizes: sizes.value.items,
      },
    },
  }
}

/** How often an open page that shows "Cannot connect" asks again. */
const CONNECT_AGAIN_MS = 30_000

/**
 * Asks the server to connect to the instance again, for a page that shows "Cannot connect": when
 * the user wants it, and by itself while `cannotConnect` and the browser tab is visible.
 */
export function useConnectAgain(name: string, cannotConnect: boolean) {
  const queryClient = useQueryClient()
  const fetching = useIsFetching({
    queryKey: getInstancesConfigurationGetQueryKey(name),
  })

  const connect = useCallback(() => {
    for (const queryKey of [
      getInstancesGetQueryKey(name),
      getInstancesConfigurationGetQueryKey(name),
    ]) {
      void queryClient.refetchQueries({ queryKey })
    }
  }, [queryClient, name])

  useEffect(() => {
    if (!cannotConnect) return
    const timer = setInterval(() => {
      if (!document.hidden) connect()
    }, CONNECT_AGAIN_MS)
    return () => clearInterval(timer)
  }, [cannotConnect, connect])

  return { onRetry: connect, retrying: fetching > 0 }
}
