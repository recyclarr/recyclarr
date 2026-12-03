import type { ApiProblemDetails } from "@/api/generated/recyclarr"

/** An RFC 9457 Problem Details body, as every server error response carries. */
export type ProblemDetails = Pick<
  ApiProblemDetails,
  "title" | "detail" | "status" | "problems"
>

/**
 * The server answered with an error status. A failed `fetch` (server unreachable) throws the
 * browser's own `TypeError` instead, so callers can tell the two apart.
 */
export class ApiError extends Error {
  readonly status: number
  readonly problem: ProblemDetails | undefined
  readonly headers: Headers

  constructor(
    status: number,
    problem: ProblemDetails | undefined,
    headers: Headers
  ) {
    super(problem?.title ?? `HTTP ${status}`)
    this.name = "ApiError"
    this.status = status
    this.problem = problem
    this.headers = headers
  }
}

/**
 * The request function every generated API call uses. URLs are relative, because the server
 * serves the UI at the same origin as the API (ADR-039), and the browser sends the session cookie
 * with every request.
 */
export async function apiFetch<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin" })
  const text = await response.text()
  const body: unknown = text ? JSON.parse(text) : undefined

  if (!response.ok) {
    throw new ApiError(
      response.status,
      body as ProblemDetails | undefined,
      response.headers
    )
  }

  return body as T
}
