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
  useMatches,
  useRouter,
  type AnyRouteMatch,
  type AnyRouter,
  type RouterHistory,
} from "@tanstack/react-router"

import { useAuthDeleteSession } from "@/api/generated/recyclarr"
import { isUnauthorized, useBrowserSession } from "@/api/session"
import { AppFrame } from "@/components/app-frame"
import type { BackLinkProps } from "@/components/back-link"
import { pathOf, withOrigins } from "@/lib/origin-history"
import {
  CustomFormatsRoute,
  MediaManagementRoute,
  ProfileRoute,
  QualityProfilesRoute,
  QualitySizesRoute,
} from "@/instance-config-routes"
import {
  AddInstanceRoute,
  InstanceGeneralRoute,
  InstanceRoute,
} from "@/instance-routes"
import { HOME, sidebarAt } from "@/navigation"
import { InstancesPage } from "@/pages/instances/instances-page"
import { NotFoundPage } from "@/pages/not-found-page"
import { OverviewPage } from "@/pages/overview-page"
import { PARTS, type PartKey } from "@/pages/quality-profiles/profile-model"
import { SettingsPage } from "@/pages/settings-page"
import { CheckingSignIn, SignInPage } from "@/pages/sign-in-page"
import { SyncHistoryPage } from "@/pages/sync-history/sync-history-page"
import { SyncResultsPage } from "@/pages/sync-results/sync-results-page"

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

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** The page's title, for the browser tab and for back links that lead to the page. */
    title?: string | ((params: Record<string, string>) => string)
  }
}

/** The title of the deepest route that declares one, among the routes matching a location. */
function titleOf(
  matches: Pick<AnyRouteMatch, "staticData" | "params">[]
): string | undefined {
  const match = matches.findLast((m) => m.staticData.title)
  const title = match?.staticData.title
  return typeof title === "function"
    ? title(match?.params as Record<string, string>)
    : title
}

function Root() {
  const state = useBrowserSession()
  const title = useMatches({ select: titleOf })
  return (
    <>
      {title && <title>{`${title} - Recyclarr`}</title>}
      {state.session ? (
        <SessionContext value={state}>
          <Outlet />
        </SessionContext>
      ) : (
        <CheckingSignIn />
      )}
    </>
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
  staticData: { title: "Sign in" },
  // `error` is the reason the server's single sign-on callback names when it fails. `signedOut`
  // marks the page a sign-out leads to; it lives in the address, not in memory, so a reload or a
  // session check when the tab regains focus cannot start an automatic redirect that signs the
  // user straight back in.
  validateSearch: (
    search: Record<string, unknown>
  ): { returnTo?: string; error?: string; signedOut?: boolean } => ({
    ...(typeof search.returnTo === "string" && { returnTo: search.returnTo }),
    ...(typeof search.error === "string" && { error: search.error }),
    ...(search.signedOut === true && { signedOut: true }),
  }),
  component: SignInRoute,
})

/**
 * The sign-in page. A browser that is already signed in, or signs in here, goes on to the return
 * address, replacing this page in the history so Back does not show the form again. So does one
 * on a server that needs no sign-in, and one the single sign-on callback just signed in.
 */
function SignInRoute() {
  const { session, signedIn } = useSession()
  const { returnTo, error, signedOut } = signInRoute.useSearch()

  // Also where a successful sign-in leads: it changes the session, and this page renders again
  if (session?.status === "signed-in" || session?.status === "open") {
    return <ReplaceAddress href={safeReturnTo(returnTo)} />
  }

  return (
    <SignInPage
      sessionEnded={session?.status === "signed-out" && session.ended}
      signedOutByUser={signedOut}
      returnTo={returnTo}
      callbackError={error}
      onSignedIn={signedIn}
    />
  )
}

/**
 * The link back to the entry's origin (see `withOrigins`), on pages outside the sidebar only. No
 * link when the entry has no origin or no route at the origin declares a title.
 */
function backLinkFor(
  router: AnyRouter,
  location: { pathname: string; search: object; state: { origin?: string } }
): BackLinkProps | undefined {
  const { origin } = location.state
  const inSidebar =
    sidebarAt(location.pathname).listed && !("add" in location.search)
  if (!origin || inSidebar) return undefined
  const title = titleOf(router.matchRoutes(pathOf(origin)))
  if (!title) return undefined
  return {
    title,
    href: router.history.createHref(origin),
    onBack: () => router.history.back(),
  }
}

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  component: AppLayout,
})

/**
 * The frame around every page that needs a session. Without one, the browser goes to the sign-in
 * page with this page as its return address; after the user signs out, it goes there without one
 * and with the sign-out marker.
 * On a server that needs no sign-in, the frame shows no user and no Sign out button.
 */
function AppLayout() {
  const { session, signedOut } = useSession()
  const router = useRouter()
  const location = useLocation()
  const signOut = useAuthDeleteSession({
    mutation: { onSuccess: () => signedOut() },
  })

  if (session?.status !== "signed-in" && session?.status !== "open") {
    // The address changes before this layout leaves; a second redirect would wrap the first
    if (location.pathname === "/sign-in") return null
    const href = session?.byUser
      ? "/sign-in?signedOut=true"
      : `/sign-in?returnTo=${encodeURIComponent(location.href)}`
    return <ReplaceAddress href={href} />
  }

  const sidebar = sidebarAt(location.pathname)
  return (
    <AppFrame
      nav={sidebar.nav}
      home={HOME}
      currentHref={sidebar.href}
      back={backLinkFor(router, location)}
      user={
        session.status === "signed-in"
          ? {
              username: session.username,
              onSignOut: () => signOut.mutate(),
              signingOut: signOut.isPending,
              // A 401 means the session had already ended; that shows the sign-in page instead
              signOutFailed: signOut.isError && !isUnauthorized(signOut.error),
              onDismissSignOutFailure: signOut.reset,
            }
          : undefined
      }
    >
      <Outlet />
    </AppFrame>
  )
}

const overviewRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "overview",
  staticData: { title: "Overview" },
  component: OverviewPage,
})

const instancesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances",
  staticData: { title: "Instances" },
  validateSearch: (
    search: Record<string, unknown>
  ): { add?: true; instance?: string } => ({
    ...(search.add === true && { add: true }),
    ...(typeof search.instance === "string" && { instance: search.instance }),
  }),
  // Links from before each instance had its own page
  beforeLoad: ({ search }) => {
    if (search.instance === undefined) return
    throw redirect({
      to: "/instances/$name",
      params: { name: search.instance },
      replace: true,
    })
  },
  component: InstancesRoute,
})

/** The Instances page, or with `?add=true` the page that adds one. */
function InstancesRoute() {
  const { add } = instancesRoute.useSearch()
  return add ? <AddInstanceRoute /> : <InstancesPage />
}

const instanceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name",
  staticData: { title: ({ name }) => name },
  component: InstanceRoute,
})

const instanceGeneralRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name/general",
  staticData: { title: "General" },
  component: InstanceGeneralRoute,
})

const qualityProfilesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name/quality-profiles",
  staticData: { title: "Quality Profiles" },
  component: QualityProfilesRoute,
})

const profileRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name/quality-profiles/$profile",
  staticData: { title: ({ profile }) => profile },
  validateSearch: (search: Record<string, unknown>): { part?: PartKey } => {
    const part = PARTS.find((p) => p.key === search.part)
    return part ? { part: part.key } : {}
  },
  component: ProfileRoute,
})

const customFormatsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name/custom-formats",
  staticData: { title: "Custom Formats" },
  component: CustomFormatsRoute,
})

const qualitySizesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name/quality-sizes",
  staticData: { title: "Quality Sizes" },
  component: QualitySizesRoute,
})

const mediaManagementRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "instances/$name/media-management",
  staticData: { title: "Media Management" },
  component: MediaManagementRoute,
})

const syncHistoryRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "syncs",
  staticData: { title: "Sync history" },
  component: SyncHistoryPage,
})

const syncResultsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "syncs/$jobId",
  staticData: { title: "Sync results" },
  validateSearch: (search: Record<string, unknown>): { instance?: string } =>
    typeof search.instance === "string" ? { instance: search.instance } : {},
  component: SyncResultsRoute,
})

/**
 * One sync's results; `?instance=` names the instance its detail shows. Picking an instance
 * replaces the history entry, so Back leaves the page instead of stepping through picks.
 */
function SyncResultsRoute() {
  const { jobId } = syncResultsRoute.useParams()
  const { instance } = syncResultsRoute.useSearch()
  const navigate = syncResultsRoute.useNavigate()
  return (
    // A new sync starts with fresh open sections
    <SyncResultsPage
      key={jobId}
      jobId={jobId}
      instance={instance}
      onInstanceChange={(name) =>
        void navigate({ search: { instance: name }, replace: true })
      }
    />
  )
}

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "settings",
  staticData: { title: "Settings" },
  component: SettingsPage,
})

const notFoundRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "$",
  staticData: { title: "Page not found" },
  component: () => <NotFoundPage />,
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  signInRoute,
  appRoute.addChildren([
    overviewRoute,
    instancesRoute,
    instanceRoute,
    instanceGeneralRoute,
    qualityProfilesRoute,
    profileRoute,
    customFormatsRoute,
    qualitySizesRoute,
    mediaManagementRoute,
    syncHistoryRoute,
    syncResultsRoute,
    settingsRoute,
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
  return createRouter({ routeTree, history: withOrigins(history) })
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
