import {
  useInstancesGet,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import type { ConfigData } from "@/components/config-page"
import type { LiveInstance } from "@/lib/config-instance"
import { queryData } from "@/lib/query-data"

/**
 * One instance with the version its service reports. Reading the version can take the server 10
 * seconds, so it is not polled, and the page does not wait for it when `listed`, the polled
 * instance list, already has the instance. The list also keeps the status current.
 */
export function useLiveInstance(
  name: string,
  listed: InstanceResponse[] = []
): ConfigData<LiveInstance> {
  // A variable of its own, because nested calls lose the response's type
  const query = useInstancesGet(name)
  const data = queryData(query)
  const instance =
    listed.find((i) => i.name.toLowerCase() === name.toLowerCase()) ??
    query.data
  if (!instance) return data.state === "ready" ? { state: "loading" } : data
  return {
    state: "ready",
    value: { instance, version: query.data?.serviceVersion ?? undefined },
  }
}
