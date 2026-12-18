import type { ApiProblemDetails } from "@/api/generated/recyclarr"

/** An RFC 9457 Problem Details body, as every server error response carries. */
export type ProblemDetails = Pick<
  ApiProblemDetails,
  "title" | "detail" | "status" | "problems"
>

/**
 * The server answered with an error status, or with a body that is not JSON. A failed `fetch`
 * (server unreachable) throws the browser's own `TypeError` instead, so callers can tell the two
 * apart.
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
 * Something other than the Recyclarr server answered: the body is not JSON, which every API
 * response the web UI reads is. A reverse proxy in front of the server sends such answers, for
 * example an HTML error page or its own sign-in page. The error keeps the answer's status, so a
 * proxy's 401 still ends the session and retries follow the usual rules.
 */
export class UnexpectedResponseError extends ApiError {
  constructor(status: number, headers: Headers) {
    super(status, undefined, headers)
    this.name = "UnexpectedResponseError"
  }
}

/** Whether a `Content-Type` is `application/json` or a `+json` type such as Problem Details. */
function isJson(contentType: string | null) {
  const mediaType = contentType?.split(";", 1)[0].trim().toLowerCase() ?? ""
  return mediaType === "application/json" || mediaType.endsWith("+json")
}

/**
 * Whether a failed query is worth asking again. A 4xx answer will not change on its own: a 401
 * must reach the session handler at once, not after seconds of retries. Server errors and an
 * unreachable server get up to three more attempts.
 */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  if (error instanceof ApiError && error.status < 500) return false
  return failureCount < 3
}

/**
 * The request function every generated API call uses. URLs are relative, because the server
 * serves the UI at the same origin as the API (ADR-039), and the browser sends the session cookie
 * with every request. Every request carries the web UI header, without which the server refuses
 * browser requests that change data (ADR-040).
 */
export async function apiFetch<T>(url: string, init: RequestInit): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set("X-Recyclarr-Web-UI", "true")
  const response = await fetch(url, {
    ...init,
    headers,
    credentials: "same-origin",
  })
  const text = await response.text()
  if (text && !isJson(response.headers.get("Content-Type"))) {
    throw new UnexpectedResponseError(response.status, response.headers)
  }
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
