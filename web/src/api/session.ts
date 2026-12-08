import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { ApiError } from "@/api/fetch"
import {
  authGetSession,
  getAuthGetSignInOptionsQueryKey,
  getAuthGetSignInOptionsQueryOptions,
  type SessionResponse,
} from "@/api/generated/recyclarr"

/**
 * Whether this browser is signed in, as the app last learned from the server. `open` means the
 * server needs no sign-in, so the app shows its pages without a user. `ended` marks a session that
 * ended while the user was signed in (it expired, or the server restarted with other credentials),
 * so the sign-in page can say why it appears. `byUser` marks a session the user ended by signing
 * out, so the app does not offer to return to the page they left.
 */
export type BrowserSession =
  | { status: "open" }
  | { status: "signed-in"; username: string }
  | { status: "signed-out"; ended: boolean; byUser?: boolean }

// Not the generated `GET /auth/session` key: this cache entry holds `BrowserSession`, not the
// response body
const SESSION_KEY = ["browser-session"] as const

const SIGNED_OUT: BrowserSession = { status: "signed-out", ended: false }

/** The server refused the request because the browser has no valid session. */
export function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401
}

/**
 * The app's single record of whether the browser is signed in. It asks the server once at start
 * and again when the browser tab regains focus: first which sign-in options are on, where `none`
 * means the server needs no sign-in, then whether the browser has a session. The server's 401
 * answer means signed out, not an error. A 401 from any other API call while signed in also ends
 * the session, because the server no longer accepts the cookie; while open, it means the server
 * now asks for sign-in. `session` is undefined only while the first check runs; a check that
 * cannot reach the server counts as signed out, and the sign-in page then reports the server as
 * unreachable.
 */
export function useBrowserSession() {
  const queryClient = useQueryClient()

  const query = useQuery<BrowserSession>({
    queryKey: SESSION_KEY,
    queryFn: async ({ signal }) => {
      // Shares the sign-in page's cache entry, so that page does not ask again
      const options = await queryClient.fetchQuery(
        getAuthGetSignInOptionsQueryOptions()
      )
      if (options.methods.includes("none")) return { status: "open" }

      try {
        const session = await authGetSession({ signal })
        return { status: "signed-in", username: session.username }
      } catch (error) {
        if (!isUnauthorized(error)) throw error
        // Keeps the notice when a refetch confirms a session that already ended
        const previous = queryClient.getQueryData<BrowserSession>(SESSION_KEY)
        const ended =
          previous?.status === "signed-in" ||
          (previous?.status === "signed-out" && previous.ended)
        return { status: "signed-out", ended }
      }
    },
    // The sign-in page retries its own request and shows when the server cannot be reached
    retry: false,
  })

  useEffect(() => {
    const endSession = (error: unknown) => {
      if (!isUnauthorized(error)) return
      const current = queryClient.getQueryData<BrowserSession>(SESSION_KEY)
      if (current?.status === "signed-in") {
        const ended: BrowserSession = { status: "signed-out", ended: true }
        queryClient.setQueryData<BrowserSession>(SESSION_KEY, ended)
      } else if (current?.status === "open") {
        // The cached options still say `none`; the sign-in page must ask the server again
        // instead of showing them
        queryClient.removeQueries({
          queryKey: getAuthGetSignInOptionsQueryKey(),
        })
        queryClient.setQueryData<BrowserSession>(SESSION_KEY, SIGNED_OUT)
      }
    }
    const unsubscribeQueries = queryClient
      .getQueryCache()
      .subscribe((event) => {
        if (event.type === "updated" && event.action.type === "error") {
          endSession(event.action.error)
        }
      })
    const unsubscribeMutations = queryClient
      .getMutationCache()
      .subscribe((event) => {
        if (event.type === "updated" && event.action.type === "error") {
          endSession(event.action.error)
        }
      })
    return () => {
      unsubscribeQueries()
      unsubscribeMutations()
    }
  }, [queryClient])

  return {
    session: query.data ?? (query.isError ? SIGNED_OUT : undefined),
    signedIn: (session: SessionResponse) => {
      const signedIn: BrowserSession = {
        status: "signed-in",
        username: session.username,
      }
      queryClient.setQueryData<BrowserSession>(SESSION_KEY, signedIn)
    },
    signedOut: () => {
      const signedOut: BrowserSession = {
        status: "signed-out",
        ended: false,
        byUser: true,
      }
      queryClient.setQueryData<BrowserSession>(SESSION_KEY, signedOut)
    },
  }
}
