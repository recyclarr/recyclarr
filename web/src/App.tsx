import { createContext, use, useEffect } from "react"
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  RouterProvider,
  useLocation,
  useRouter,
  type RouterHistory,
} from "@tanstack/react-router"

import { useAuthDeleteSession } from "@/api/generated/recyclarr"
import { isUnauthorized, useBrowserSession } from "@/api/session"
import { AppFrame } from "@/components/app-frame"
import { NAV } from "@/navigation"
import { InstancesPage } from "@/pages/instances/instances-page"
import { NotFoundPage } from "@/pages/not-found-page"
import { OverviewPage } from "@/pages/overview-page"
import { CheckingSignIn, SignInPage } from "@/pages/sign-in-page"
import { SyncResultsPage } from "@/pages/sync-results/sync-results-page"

/** Where `/` and sign-in lead when the sign-in URL names no usable return address. */
const HOME = "/overview"

/**
 * The return address after sign-in, if `returnTo` is a path on this site. Anything that could
 * leave the site (`//host`, a full URL, a backslash, which browsers read as `/`, or a control
 * character, which browsers drop) falls back to the Overview page.
 */
export function safeReturnTo(returnTo: string | undefined) {
  const usable =
    returnTo !== undefined &&
    returnTo.startsWith("/") &&
    !returnTo.startsWith("//") &&
    !returnTo.startsWith("/sign-in") &&
    !Array.from(returnTo).some(isUnsafeCharacter)
  return usable ? returnTo : HOME
}

function isUnsafeCharacter(character: string) {
  const code = character.charCodeAt(0)
  return character === "\\" || code < 0x20 || code === 0x7f
}

type SessionState = ReturnType<typeof useBrowserSession>

// Every route reads the one session record the root route keeps
const SessionContext = createContext<SessionState | null>(null)

function useSession() {
  const session = use(SessionContext)
  if (!session) throw new Error("useSession needs the app's root route")
  return session
}

function Root() {
  const state = useBrowserSession()
  if (!state.session) return <CheckingSignIn />
  return (
    <SessionContext value={state}>
      <Outlet />
    </SessionContext>
  )
}

/**
 * Replaces the current history entry with an address only known at run time, such as a return
 * address from the URL; typed navigation accepts only the app's own route paths.
 */
function ReplaceAddress(props: { href: string }) {
  const router = useRouter()
  useEffect(() => router.history.replace(props.href), [router, props.href])
  return null
}

const rootRoute = createRootRoute({ component: Root })

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: HOME, replace: true })
  },
})

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "sign-in",
  validateSearch: (search: Record<string, unknown>): { returnTo?: string } =>
    typeof search.returnTo === "string" ? { returnTo: search.returnTo } : {},
  component: SignInRoute,
})

/**
 * The sign-in page. A browser that is already signed in, or signs in here, goes on to the return
 * address, replacing this page in the history so Back does not show the form again.
 */
function SignInRoute() {
  const { session, signedIn } = useSession()
  const { returnTo } = signInRoute.useSearch()

  // Also where a successful sign-in leads: it changes the session, and this page renders again
  if (session?.status === "signed-in") {
    return <ReplaceAddress href={safeReturnTo(returnTo)} />
  }

  return (
    <>
      <title>Sign in - Recyclarr</title>
      <SignInPage
        sessionEnded={session?.status === "signed-out" && session.ended}
        onSignedIn={signedIn}
      />
    </>
  )
}

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  component: SignedInLayout,
})

/**
 * The frame around every page that needs a session. Without one, the browser goes to the sign-in
 * page with this page as its return address; after the user signs out, it goes there without one.
 */
function SignedInLayout() {
  const { session, signedOut } = useSession()
  const location = useLocation()
  const signOut = useAuthDeleteSession({
    mutation: { onSuccess: () => signedOut() },
  })

  if (session?.status !== "signed-in") {
    // The address changes before this layout leaves; a second redirect would wrap the first
    if (location.pathname === "/sign-in") return null
    const href = session?.byUser
      ? "/sign-in"
      : `/sign-in?returnTo=${encodeURIComponent(location.href)}`
    return <ReplaceAddress href={href} />
  }

  return (
    <AppFrame
      nav={NAV}
      currentHref={location.pathname}
      user={{
        username: session.username,
        onSignOut: () => signOut.mutate(),
        signingOut: signOut.isPending,
        // A 401 means the session had already ended; that shows the sign-in page instead
        signOutFailed: signOut.isError && !isUnauthorized(signOut.error),
        onDismissSignOutFailure: signOut.reset,
      }}
    >
      <Outlet />
    </AppFrame>
  )
}

const overviewRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "overview",
  component: () => (
    <>
      <title>Overview - Recyclarr</title>
      <OverviewPage />
    </>
  ),
})

const instancesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances",
  component: () => (
    <>
      <title>Instances - Recyclarr</title>
      <InstancesPage />
    </>
  ),
})

const syncResultsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "syncs/$jobId",
  validateSearch: (search: Record<string, unknown>): { instance?: string } =>
    typeof search.instance === "string" ? { instance: search.instance } : {},
  component: SyncResultsRoute,
})

/** One sync's results; `?instance=` names the instance to show first and open. */
function SyncResultsRoute() {
  const { jobId } = syncResultsRoute.useParams()
  const { instance } = syncResultsRoute.useSearch()
  return (
    <>
      <title>Sync results - Recyclarr</title>
      {/* A new sync starts with fresh open sections */}
      <SyncResultsPage key={jobId} jobId={jobId} focus={instance} />
    </>
  )
}

const notFoundRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "$",
  component: () => (
    <>
      <title>Page not found - Recyclarr</title>
      <NotFoundPage />
    </>
  ),
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  signInRoute,
  appRoute.addChildren([
    overviewRoute,
    instancesRoute,
    syncResultsRoute,
    notFoundRoute,
  ]),
])

/**
 * The app's router over the given history: the browser's address bar in the app, a memory
 * history in stories.
 */
export function createAppRouter(
  history: RouterHistory = createBrowserHistory()
) {
  return createRouter({ routeTree, history })
}

export type AppRouter = ReturnType<typeof createAppRouter>

declare module "@tanstack/react-router" {
  interface Register {
    router: AppRouter
  }
}

/**
 * The app root. Each page has its own URL; a browser without a valid session goes to
 * `/sign-in?returnTo=<page>` and comes back to that page after signing in.
 */
export function App(props: { router: AppRouter }) {
  return <RouterProvider router={props.router} />
}

export default App
