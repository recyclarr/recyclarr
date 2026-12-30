import {
  useInstancesGet,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import type { ConfigData } from "@/components/config-page"
import type { LiveInstance } from "@/lib/config-instance"
import { queryData } from "@/lib/query-data"

/**
 * One instance with the version its service reports. Reading the version can take the server 10
 * seconds, so it is not polled; `listed`, the polled instance list, keeps the status current.
 */
export function useLiveInstance(
  name: string,
  listed: InstanceResponse[] = []
): ConfigData<LiveInstance> {
  // A variable of its own, because nested calls lose the response's type
  const query = useInstancesGet(name)
  const data = queryData(query)
  if (data.state !== "ready") return data
  const { serviceVersion, ...instance } = data.value
  return {
    state: "ready",
    value: {
      instance: listed.find((i) => i.name === instance.name) ?? instance,
      version: serviceVersion ?? undefined,
    },
  }
}
