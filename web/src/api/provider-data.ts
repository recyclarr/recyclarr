import { ApiError } from "./fetch"

/**
 * Why the server cannot answer yet: it has no provider data (guides and templates) in use, because
 * it still loads it after a start, or because it could not download it.
 */
export type ProviderDataProblem = "loading" | "unavailable"

const PROBLEM_CODES: Partial<Record<string, ProviderDataProblem>> = {
  providerDataLoading: "loading",
  providerDataUnavailable: "unavailable",
}

/** The provider data problem behind a failed request, or undefined when it failed otherwise. */
export function providerDataProblem(error: unknown) {
  if (!(error instanceof ApiError)) return undefined
  return error.problem?.problems
    ?.map((p) => PROBLEM_CODES[p.code])
    .find((problem) => problem !== undefined)
}

/** Why a query has no data yet, or undefined when it has data or waits for something else. */
export function providerDataWait(query: {
  data: unknown
  failureReason: unknown
}) {
  if (query.data !== undefined) return undefined
  return providerDataProblem(query.failureReason)
}
