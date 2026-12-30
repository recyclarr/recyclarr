import { useQueryClient } from "@tanstack/react-query"

import {
  getDiagnosticsListQueryKey,
  getInstancesListQueryKey,
} from "@/api/generated/recyclarr"

/**
 * Reloads everything a write to one instance can change: the instance itself with its
 * configuration, the status of others, and the server's diagnostics.
 */
export function useRefreshInstances() {
  const queryClient = useQueryClient()
  const [instances] = getInstancesListQueryKey()
  return () => {
    void queryClient.invalidateQueries({
      predicate: ({ queryKey: [address] }) =>
        typeof address === "string" &&
        (address === instances || address.startsWith(`${instances}/`)),
    })
    void queryClient.invalidateQueries({
      queryKey: getDiagnosticsListQueryKey(),
    })
  }
}
