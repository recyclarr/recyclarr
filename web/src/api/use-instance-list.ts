import { useQuery } from "@tanstack/react-query"

import {
  getInstancesListQueryKey,
  instancesList,
  type ListInstancesResponse,
} from "@/api/generated/recyclarr"
import { isSyncing } from "@/lib/instance-display"
import { POLL_IDLE_MS, POLL_SYNCING_MS } from "@/lib/sync-polling"

/**
 * The instance list, reloaded so every sync the server runs shows without a page reload, whatever
 * started it: every 5 seconds, every second while an instance has an active sync or `watching`
 * says the caller follows one, and not while the browser tab is hidden. Every page that shows
 * instances uses this one policy. `onList` sees each list as it arrives, with the time its request
 * was sent, so a caller can follow sync jobs through the list.
 *
 * Replacing the poll with server push only changes when the list reloads.
 */
export function useInstanceList(
  options: {
    onList?: (list: ListInstancesResponse, requestedAt: number) => void
    watching?: () => boolean
  } = {}
) {
  return useQuery({
    queryKey: getInstancesListQueryKey(),
    queryFn: async ({ signal }) => {
      const requestedAt = Date.now()
      const list = await instancesList({ signal })
      options.onList?.(list, requestedAt)
      return list
    },
    refetchInterval: (query) =>
      options.watching?.() || query.state.data?.instances.some(isSyncing)
        ? POLL_SYNCING_MS
        : POLL_IDLE_MS,
  })
}
