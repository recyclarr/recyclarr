import type { UseQueryResult } from "@tanstack/react-query"

import { providerDataWait } from "@/api/provider-data"
import type { ConfigData } from "@/components/config-page"
import { errorMessage } from "@/lib/instance-display"

/** A request's result as an instance's page takes it. Data that loaded once stays on the page. */
export function queryData<T>(query: UseQueryResult<T, unknown>): ConfigData<T> {
  if (query.data !== undefined) return { state: "ready", value: query.data }
  switch (providerDataWait(query)) {
    case "loading":
      return { state: "providerDataLoading" }
    case "unavailable":
      return { state: "providerDataUnavailable", error: query.failureReason }
  }
  if (query.isPending) return { state: "loading" }
  return {
    state: "failed",
    reason: errorMessage(query.error),
    onRetry: () => void query.refetch(),
    retrying: query.isFetching,
  }
}
