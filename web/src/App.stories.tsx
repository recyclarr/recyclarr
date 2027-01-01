import type { StoryContext } from "@storybook/react-vite"
import { createMemoryHistory } from "@tanstack/react-router"
import { http, HttpResponse } from "msw"
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test"

import type {
  CreateInstanceRequest,
  InstanceResponse,
  UpdateInstanceRequest,
} from "@/api/generated/recyclarr"
import {
  SERIES_SIZES_RESPONSE,
  SONARR_CONFIGURATION,
  SONARR_CONFIGURATION_OFFLINE,
} from "@/lib/sample-configuration"
import { LAST_JOB_ID, RADARR_4K, SONARR_MAIN } from "@/lib/sample-instances"
import {
  finishedJob,
  JOB_ID,
  OTHER_JOB_ID,
  PARTIAL_RESULTS,
  serving,
  SKIPPED_JOB,
} from "@/lib/sample-syncs"
import {
  answering,
  CONFIGURATION,
  DIAGNOSTICS,
  INSTANCE,
  INSTANCES,
  never,
  problem,
  QUALITY_SIZES,
  SESSION,
  SIGN_IN_OPTIONS,
  SINGLE_SIGN_ON_START,
  SYNC_JOB,
  SYNC_JOBS,
  SYNC_SCHEDULE,
} from "@/lib/story-api"
import { body, fill, shown } from "@/lib/story-queries"
import { fillNewInstance } from "@/pages/instance-general/story-server"

import preview from "../.storybook/preview"
import { App, createAppRouter, type AppRouter } from "./App"

const unauthorized = () => problem(401, { title: "Unauthorized" })

const alice = () => HttpResponse.json({ username: "alice" })

const signInOptions = http.get(SIGN_IN_OPTIONS, () =>
  HttpResponse.json({ methods: ["local"] })
)
const noAuth = http.get(SIGN_IN_OPTIONS, () =>
  HttpResponse.json({ methods: ["none"] })
)
// A server that needs no sign-in has no session to read
const noSession = http.get(SESSION, () => problem(404, { title: "Not Found" }))
const signedIn = http.get(SESSION, alice)
const signedOut = http.get(SESSION, unauthorized)
const signOutSucceeds = http.delete(
  SESSION,
  () => new HttpResponse(null, { status: 204 })
)

// The Overview and Instances pages' own requests, for stories that reach them
const pageRequests = [
  http.get(INSTANCES, () => HttpResponse.json({ instances: [] })),
  http.get(DIAGNOSTICS, () => HttpResponse.json({ diagnostics: [] })),
  http.get(SYNC_SCHEDULE, () =>
    HttpResponse.json({ enabled: false, cron: "@daily", timeZone: "UTC" })
  ),
]

// Each story's router starts at its `parameters.path`; play functions read its address from here
let router: AppRouter

const meta = preview.meta({
  // These stories test addresses, sessions, and history; the pages and AppFrame show the screens
  tags: ["behavior"],
  parameters: {
    layout: "fullscreen",
    path: "/instances",
    docs: {
      // On one docs page, stories would share `router` and each other's API handlers, so
      // conflicting session states redirect in a loop and the page hangs. A frame each keeps
      // them apart.
      story: { inline: false, height: "720px" },
    },
  },
  beforeEach: ({ parameters, msw }) => {
    msw.use(signInOptions, signedIn, signOutSucceeds, ...pageRequests)
    router = createAppRouter(
      createMemoryHistory({ initialEntries: [parameters.path as string] })
    )
  },
  render: () => <App router={router} />,
})

/** The address the app shows, once it settles on the expected one. */
async function expectAddress(href: string) {
  await waitFor(() => expect(router.state.location.href).toBe(href))
}

const backLink = (canvas: StoryContext["canvas"]) =>
  canvas.queryByRole("link", { name: /^Back to / })

/** Overview lists sonarr-main, whose row opens its last sync's results. */
const overviewWithLastSync = [
  answering(
    http.get(INSTANCES, () => HttpResponse.json({ instances: [SONARR_MAIN] }))
  ),
  serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
]

/** Opens sonarr-main's last sync from its Overview row, once the results show. */
async function openSyncFromOverview(canvas: StoryContext["canvas"]) {
  await userEvent.click(
    await canvas.findByRole("link", { name: /sonarr-main/ })
  )
  await canvas.findAllByRole("heading", { level: 2 })
}

/**
 * A signed-in browser sees the Instances page at its own address, with the username in the
 * sidebar footer and the tab titled for the page.
 */
export const Default = meta.story({
  tags: ["!behavior"],
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("alice")).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).toHaveAttribute("aria-current", "page")
    await waitFor(() => expect(document.title).toBe("Instances - Recyclarr"))
  },
})

/** The site root opens the Overview page, marked first in the sidebar. */
export const RootAddress = meta.story({
  parameters: { path: "/" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("alice")).toBeVisible()
    await expectAddress("/overview")
    await expect(
      canvas.getByRole("link", { name: "Overview" })
    ).toHaveAttribute("aria-current", "page")
    await waitFor(() => expect(document.title).toBe("Overview - Recyclarr"))
  },
})

/** The Recyclarr logo leads to the Overview page from any page. */
export const LogoLeadsHome = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("link", { name: "Recyclarr" })
    )
    await expectAddress("/overview")
    await expect(
      canvas.getByRole("link", { name: "Overview" })
    ).toHaveAttribute("aria-current", "page")
  },
})

/**
 * A sync's address opens its results with the named instance first, Sync history marked in the
 * sidebar as the page that owns it, and the tab titled for the page. Opened directly, the page
 * has no back link.
 */
export const SyncResultsAddress = meta.story({
  parameters: { path: `/syncs/${JOB_ID}?instance=sonarr-main` },
  beforeEach: serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
  play: async ({ canvas }) => {
    const [first] = await canvas.findAllByRole("heading", { level: 2 })
    await expect(first).toHaveTextContent(/^sonarr-main/)
    await expect(
      canvas.getByRole("link", { name: "Sync history" })
    ).toHaveAttribute("aria-current", "true")
    await waitFor(() => expect(document.title).toBe("Sync results - Recyclarr"))
    await expect(backLink(canvas)).toBeNull()
  },
})

/** A row on Sync history opens that sync's results, which lead back to Sync history. */
export const SyncFromHistory = meta.story({
  parameters: { path: "/syncs" },
  beforeEach: [
    answering(
      http.get(SYNC_JOBS, () =>
        HttpResponse.json({
          jobs: [
            {
              id: JOB_ID,
              status: "Partial",
              result: "partial",
              trigger: "Scheduled",
              createdAt: new Date().toISOString(),
              preview: false,
              instanceResults: PARTIAL_RESULTS.instances.map((i) => ({
                name: i.name,
                result: i.status,
              })),
            },
          ],
        })
      )
    ),
    serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
  ],
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: "Sync history" })
    ).toHaveAttribute("aria-current", "page")
    await waitFor(() => expect(document.title).toBe("Sync history - Recyclarr"))
    const today = within(await canvas.findByRole("list", { name: "Today" }))
    await userEvent.click(today.getByRole("link"))
    await expectAddress(`/syncs/${JOB_ID}`)
    const back = await canvas.findByRole("link", {
      name: "Back to Sync history",
    })
    await expect(back).toHaveAttribute("href", "/syncs")
  },
})

/** A sync opened from Overview leads back there, as browser Back does. */
export const BackFromSyncResults = meta.story({
  parameters: { path: "/overview" },
  beforeEach: overviewWithLastSync,
  play: async ({ canvas }) => {
    await openSyncFromOverview(canvas)
    const back = canvas.getByRole("link", { name: "Back to Overview" })
    await expect(back).toHaveAttribute("href", "/overview")
    await userEvent.click(back)
    await expectAddress("/overview")
    await expect(router.history.canGoBack()).toBe(false)
    await expect(backLink(canvas)).toBeNull()
  },
})

/** The link names the page the user came from, here another sync, not a fixed parent page. */
export const BackToOtherSync = meta.story({
  parameters: { path: `/syncs/${JOB_ID}` },
  beforeEach: [
    serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
    answering(
      http.get(SYNC_JOB, ({ params }) =>
        params.id === JOB_ID
          ? HttpResponse.json(SKIPPED_JOB)
          : HttpResponse.json(
              finishedJob(PARTIAL_RESULTS, { id: OTHER_JOB_ID })
            )
      )
    ),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("link", { name: "View that sync" })
    )
    await expectAddress(`/syncs/${OTHER_JOB_ID}`)
    await expect(
      await canvas.findByRole("link", { name: "Back to Sync results" })
    ).toHaveAttribute("href", `/syncs/${JOB_ID}`)
  },
})

/**
 * A server whose instances stay as the story left them: adding, renaming, and deleting one changes
 * what the next request returns.
 */
function instanceServer(...initial: InstanceResponse[]) {
  return (context: StoryContext) => {
    let stored = initial
    const find = (name: unknown) =>
      stored.find((i) => i.name.toLowerCase() === String(name).toLowerCase())
    const missing = () =>
      problem(404, {
        problems: [
          {
            code: "instanceNotFound",
            detail: "No instance has this name.",
            links: [],
          },
        ],
      })
    answering(
      http.get(INSTANCES, () => HttpResponse.json({ instances: stored })),
      http.get(INSTANCE, ({ params }) => {
        const instance = find(params.name)
        return instance
          ? HttpResponse.json({ ...instance, serviceVersion: "6.0.4" })
          : missing()
      }),
      http.post(INSTANCES, async ({ request }) => {
        const sent = (await request.json()) as CreateInstanceRequest
        const created = { ...RADARR_4K, ...sent, lastSync: null }
        stored = [...stored, created]
        return HttpResponse.json(created, { status: 201 })
      }),
      http.patch(INSTANCE, async ({ params, request }) => {
        const current = find(params.name)
        if (!current) return missing()
        const sent = (await request.json()) as UpdateInstanceRequest
        const changed = { ...current, name: sent.name ?? current.name }
        stored = stored.map((i) => (i === current ? changed : i))
        return HttpResponse.json(changed)
      }),
      http.delete(INSTANCE, ({ params }) => {
        stored = stored.filter((i) => i !== find(params.name))
        return new HttpResponse(null, { status: 204 })
      })
    )(context)
  }
}

/** A saved new instance opens on its own page, and Back leads to the list, not to the form. */
export const AddedInstanceOpens = meta.story({
  beforeEach: instanceServer(SONARR_MAIN),
  play: async ({ canvas, canvasElement }) => {
    const addLink = await canvas.findByRole("link", { name: "Add instance" })
    await userEvent.click(addLink)
    await expect(
      await canvas.findByRole("link", { name: "Back to Instances" })
    ).toBeVisible()
    await fillNewInstance(canvas, body(canvasElement))
    await userEvent.click(canvas.getByRole("button", { name: "Save" }))
    await expectAddress("/instances/sonarr-anime")
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "sonarr-anime" })
    ).toBeVisible()
    router.history.back()
    await expectAddress("/instances")
  },
})

/** Leaving the Add page with unsaved changes asks first, although the list has the same path. */
export const LeavingAddAsks = meta.story({
  parameters: { path: "/instances?add=true" },
  beforeEach: instanceServer(SONARR_MAIN),
  play: async ({ canvas, canvasElement }) => {
    await fill(await canvas.findByLabelText("Name"), "sonarr-anime")
    await userEvent.click(canvas.getByRole("link", { name: "Instances" }))
    await shown(
      body(canvasElement).findByRole("alertdialog", {
        name: "Discard changes?",
      })
    )
    await expectAddress("/instances?add=true")
  },
})

/** Deleting an instance returns to the list, and Back does not lead to the deleted one. */
export const DeletedInstanceReturns = meta.story({
  parameters: { path: "/overview" },
  beforeEach: instanceServer(SONARR_MAIN, RADARR_4K),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(
      await canvas.findByRole("link", { name: "Instances" })
    )
    await userEvent.click(
      await canvas.findByRole("link", { name: "Edit radarr-4k" })
    )
    await userEvent.click(await canvas.findByRole("button", { name: "Delete" }))
    const dialog = within(
      await shown(body(canvasElement).findByRole("alertdialog"))
    )
    await userEvent.click(
      dialog.getByRole("button", { name: "Delete instance" })
    )
    await expectAddress("/instances")
    await canvas.findByRole("link", { name: "View sonarr-main" })
    await waitFor(() =>
      expect(canvas.queryByRole("link", { name: "Edit radarr-4k" })).toBeNull()
    )
  },
})

/** A rename moves the page to the instance's new address. */
export const RenamedInstanceMoves = meta.story({
  parameters: { path: "/instances/radarr-4k/general" },
  beforeEach: instanceServer(RADARR_4K),
  play: async ({ canvas }) => {
    await fill(await canvas.findByLabelText("Name"), "radarr-uhd")
    await userEvent.click(canvas.getByRole("button", { name: "Save" }))
    await expectAddress("/instances/radarr-uhd/general")
    await waitFor(() =>
      expect(canvas.getByLabelText("Name")).toHaveValue("radarr-uhd")
    )
  },
})

const ODD_NAME = "4K & más/100%"

/** The sidebar marks the open page for a name whose address needs encoding. */
export const NameWithSpecialCharacters = meta.story({
  parameters: { path: "/instances" },
  beforeEach: instanceServer({ ...RADARR_4K, name: ODD_NAME }),
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("link", { name: `Edit ${ODD_NAME}` })
    )
    await canvas.findByRole("heading", { level: 1, name: ODD_NAME })
    await expect(canvas.getByRole("link", { name: ODD_NAME })).toHaveAttribute(
      "aria-current",
      "page"
    )
    await userEvent.click(canvas.getAllByRole("link", { name: /^General/ })[0])
    await canvas.findByRole("heading", { level: 1, name: "General" })
    await expect(canvas.getByRole("link", { name: "General" })).toHaveAttribute(
      "aria-current",
      "page"
    )
    await expect(await canvas.findByLabelText("Name")).toHaveValue(ODD_NAME)
    await expect(backLink(canvas)).toBeNull()
  },
})

/** A link from before instances had pages opens the instance's page, and Back skips the old one. */
export const OldInstanceLink = meta.story({
  parameters: { path: "/instances?instance=sonarr-main" },
  beforeEach: instanceServer(SONARR_MAIN),
  play: async ({ canvas }) => {
    await expectAddress("/instances/sonarr-main")
    await canvas.findByRole("heading", { level: 1, name: "sonarr-main" })
    await expect(router.history.canGoBack()).toBe(false)
  },
})

/** An address whose instance is gone says so. */
export const UnknownInstance = meta.story({
  parameters: { path: "/instances/radarr-gone" },
  beforeEach: instanceServer(SONARR_MAIN),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "No instance has this name."
    )
  },
})

/**
 * sonarr-main with its configuration. Sonarr does not answer until the story calls `connected`,
 * so the server cannot tell its version or which sizes its profile uses.
 */
let connected: () => void
function sonarrWithConfiguration(context: StoryContext) {
  let online = false
  connected = () => (online = true)
  answering(
    http.get(INSTANCES, () => HttpResponse.json({ instances: [SONARR_MAIN] })),
    http.get(INSTANCE, () =>
      HttpResponse.json({
        ...SONARR_MAIN,
        ...(online
          ? { serviceVersion: "5.0.1" }
          : { serviceFailure: "serviceUnavailable" }),
      })
    ),
    http.get(CONFIGURATION, () =>
      HttpResponse.json(
        online ? SONARR_CONFIGURATION : SONARR_CONFIGURATION_OFFLINE
      )
    ),
    http.get(QUALITY_SIZES, () =>
      HttpResponse.json({ items: [SERIES_SIZES_RESPONSE] })
    )
  )(context)
}

const PROFILE_PATH =
  "/instances/sonarr-main/quality-profiles/WEB-1080p%20Kids?part=sizes"

/** Every page of an instance opens from its sidebar while Sonarr is down. */
export const ConfigurationPages = meta.story({
  parameters: { path: "/instances/sonarr-main" },
  beforeEach: sonarrWithConfiguration,
  play: async ({ canvas }) => {
    const page = async (title: string) => {
      await userEvent.click(await canvas.findByRole("link", { name: title }))
      await canvas.findByRole("heading", { level: 1, name: title })
    }
    await expect(await canvas.findByText("1 profile")).toBeVisible()
    await page("Quality Sizes")
    await expect(await canvas.findByLabelText("Instance default")).toHaveValue(
      "series"
    )
    await expect(canvas.getByText("Default: 15")).toBeVisible()
    await page("Media Management")
    await expect(await canvas.findByLabelText("Rename episodes")).toHaveValue(
      "Yes"
    )
    await expect(canvas.getByLabelText("Season folder format")).toHaveValue(
      "Not managed"
    )
    await expect(canvas.getByLabelText("Propers and repacks")).toHaveValue(
      "Do not prefer"
    )
    await page("Custom Formats")
    await expect(await canvas.findByText("gone-from-guide")).toBeVisible()
    await expect(canvas.getByText("Not in the guide")).toBeVisible()
  },
})

/**
 * A profile's page: values that differ from the guide's name the guide's. The sidebar marks Quality
 * Profiles, which owns the page, and the back link leads there.
 */
export const ProfileFromList = meta.story({
  parameters: { path: "/instances/sonarr-main/quality-profiles" },
  beforeEach: sonarrWithConfiguration,
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("link", { name: /WEB-1080p Kids/ })
    )
    await canvas.findByRole("heading", { level: 1, name: "WEB-1080p Kids" })
    await expect(canvas.getByText("Default: WEB-1080p")).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Quality Profiles" })
    ).toHaveAttribute("aria-current")
    await expect(
      canvas.getByRole("link", { name: "Back to Quality Profiles" })
    ).toBeVisible()
    await userEvent.click(
      canvas.getByRole("button", { name: "Custom Formats" })
    )
    await expect(await canvas.findByLabelText("BR-DISK score")).toHaveValue(
      "-500"
    )
    await expect(
      canvas.getByRole("checkbox", { name: "Extras" })
    ).not.toBeChecked()
    await expect(canvas.getByText("Not in the guide")).toBeVisible()
  },
})

/**
 * Switching to another profile keeps the open part, and the back link still leads to the list.
 * Profiles that share a name are in the menu once, because they share a page.
 */
export const ProfileSwitched = meta.story({
  parameters: { path: "/instances/sonarr-main/quality-profiles" },
  beforeEach: [
    sonarrWithConfiguration,
    answering(
      http.get(CONFIGURATION, () => {
        const [kids] = SONARR_CONFIGURATION.qualityProfiles
        const uhd = { ...kids, name: "WEB-2160p" }
        return HttpResponse.json({
          ...SONARR_CONFIGURATION,
          qualityProfiles: [kids, uhd, uhd],
        })
      })
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(
      await canvas.findByRole("link", { name: /WEB-1080p Kids/ })
    )
    await userEvent.click(
      await canvas.findByRole("button", { name: "Upgrades" })
    )
    await expectAddress(
      "/instances/sonarr-main/quality-profiles/WEB-1080p%20Kids?part=upgrades"
    )
    await userEvent.click(
      canvas.getByRole("button", { name: "Switch profile" })
    )
    const menu = within(await shown(body(canvasElement).findByRole("menu")))
    await expect(menu.getAllByRole("menuitem")).toHaveLength(2)
    await userEvent.click(menu.getByRole("menuitem", { name: "WEB-2160p" }))
    await expectAddress(
      "/instances/sonarr-main/quality-profiles/WEB-2160p?part=upgrades"
    )
    await canvas.findByRole("heading", { level: 1, name: "WEB-2160p" })
    await userEvent.click(
      canvas.getByRole("link", { name: "Back to Quality Profiles" })
    )
    await expectAddress("/instances/sonarr-main/quality-profiles")
    await expect(router.history.canGoBack()).toBe(false)
  },
})

/** Try again asks Sonarr again, and shows the sizes and the version once it answers. */
export const ConnectedOnTryAgain = meta.story({
  parameters: { path: PROFILE_PATH },
  beforeEach: sonarrWithConfiguration,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot connect"
    )
    connected()
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expect(await canvas.findByLabelText("Sizes")).toHaveValue("series")
    await expect(await canvas.findByText("Sonarr v5.0.1")).toBeVisible()
  },
})

/**
 * Makes every wait of 20 to 60 seconds take 100 ms, whichever browser timer the app uses. Shorter
 * ones stay, because the test library's own time limit is 10 seconds.
 */
function shortenLongWaits() {
  const spies = (["setTimeout", "setInterval"] as const).map((timer) => {
    const real = window[timer].bind(window) as (
      run: TimerHandler,
      ms?: number,
      ...args: unknown[]
    ) => number
    const shortened = (run: TimerHandler, ms = 0, ...args: unknown[]) =>
      real(run, ms >= 20_000 && ms <= 60_000 ? 100 : ms, ...args)
    return spyOn(window, timer).mockImplementation(
      shortened as unknown as typeof setTimeout & typeof setInterval
    )
  })
  return () => spies.forEach((spy) => spy.mockRestore())
}

/** An open page that shows "Cannot connect" asks again by itself. */
export const ConnectedByItself = meta.story({
  parameters: { path: PROFILE_PATH },
  beforeEach: [sonarrWithConfiguration, shortenLongWaits],
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot connect"
    )
    connected()
    await expect(await canvas.findByLabelText("Sizes")).toHaveValue("series")
  },
})

/** An address whose profile is gone says so. */
export const UnknownProfile = meta.story({
  parameters: { path: "/instances/sonarr-main/quality-profiles/gone" },
  beforeEach: sonarrWithConfiguration,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "This instance has no quality profile with this name."
    )
  },
})

/**
 * Sidebar pages have no back link. A link to the page the user is on adds no history entry, as in
 * a browser.
 */
export const SidebarPageHasNoBackLink = meta.story({
  parameters: { path: "/overview" },
  play: async ({ canvas }) => {
    const instances = await canvas.findByRole("link", { name: "Instances" })
    await userEvent.click(instances)
    await expectAddress("/instances")
    await expect(instances).toHaveAttribute("aria-current", "page")
    await expect(backLink(canvas)).toBeNull()
    const entries = router.history.length
    await userEvent.click(instances)
    await expect(router.history.length).toBe(entries)
  },
})

/** A new history entry on the same page, such as another instance named first, leads nowhere. */
export const SameAddressHasNoOrigin = meta.story({
  parameters: { path: "/overview" },
  beforeEach: overviewWithLastSync,
  play: async ({ canvas }) => {
    await openSyncFromOverview(canvas)
    await expect(backLink(canvas)).not.toBeNull()
    await router.navigate({
      to: "/syncs/$jobId",
      params: { jobId: LAST_JOB_ID },
      search: { instance: "radarr-4k" },
    })
    await waitFor(() => expect(backLink(canvas)).toBeNull())
  },
})

/** Signing in on the way to a sync leaves no link back to the sign-in page. */
export const SignInRedirectIsNoOrigin = meta.story({
  parameters: { path: `/syncs/${JOB_ID}` },
  beforeEach: [
    serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
    ({ msw }) => {
      msw.use(signedOut, http.post(SESSION, alice))
    },
  ],
  play: async ({ canvas }) => {
    await signIn(canvas)
    await canvas.findAllByRole("heading", { level: 2 })
    await expectAddress(`/syncs/${JOB_ID}`)
    await expect(backLink(canvas)).toBeNull()
  },
})

let sessionChecksBeforeEnd = 0

/**
 * The session ends on a sync opened from Overview. After signing in again, the link still leads
 * back to Overview, because the sign-in redirects replaced history entries without changing the
 * one before.
 */
export const SessionEndKeepsOrigin = meta.story({
  parameters: { path: "/overview" },
  beforeEach: [
    ...overviewWithLastSync,
    ({ msw }) => {
      sessionChecksBeforeEnd = 0
      msw.use(
        http.get(SESSION, () =>
          ++sessionChecksBeforeEnd === 2 ? unauthorized() : alice()
        ),
        http.post(SESSION, alice)
      )
    },
  ],
  play: async ({ canvas }) => {
    await openSyncFromOverview(canvas)
    window.dispatchEvent(new Event("visibilitychange"))
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
    await signIn(canvas)
    await userEvent.click(
      await canvas.findByRole("link", { name: "Back to Overview" })
    )
    await expectAddress("/overview")
  },
})

/** An address that is no page shows "Page not found" inside the app, with no sidebar item marked. */
export const UnknownAddress = meta.story({
  parameters: { path: "/foo" },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expectAddress("/foo")
    await expect(canvas.queryAllByRole("link", { current: true })).toHaveLength(
      0
    )
    await waitFor(() =>
      expect(document.title).toBe("Page not found - Recyclarr")
    )
  },
})

/** Without a session, a page address goes to the sign-in page, which names it as the return. */
export const SignedOutRedirect = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(signedOut)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expectAddress("/sign-in?returnTo=%2Finstances")
    await waitFor(() => expect(document.title).toBe("Sign in - Recyclarr"))
  },
})

/** A signed-in browser that opens the sign-in page goes on to its return address. */
export const SignedInAtSignIn = meta.story({
  parameters: { path: "/sign-in?returnTo=%2Ffoo" },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expectAddress("/foo")
  },
})

async function signIn(canvas: StoryContext["canvas"]) {
  await userEvent.type(await canvas.findByLabelText("Username"), "alice")
  await userEvent.type(
    canvas.getByLabelText("Password"),
    "correct horse battery"
  )
  await userEvent.click(canvas.getByRole("button", { name: "Sign in" }))
}

/** A story where signing in with the given `returnTo` value leads to the Overview page. */
function leadsHome(returnTo: string) {
  return {
    parameters: { path: `/sign-in?returnTo=${encodeURIComponent(returnTo)}` },
    beforeEach: ({ msw }: StoryContext) => {
      msw.use(signedOut, http.post(SESSION, alice))
    },
    play: async ({ canvas }: StoryContext) => {
      await signIn(canvas)
      await expect(await canvas.findByText("alice")).toBeVisible()
      await expectAddress("/overview")
    },
  }
}

/** Signing in without a return address leads to the Overview page. */
export const SignInWithoutReturn = meta.story({
  parameters: { path: "/sign-in" },
  beforeEach: ({ msw }) => {
    msw.use(signedOut, http.post(SESSION, alice))
  },
  play: async ({ canvas }) => {
    await signIn(canvas)
    await expect(await canvas.findByText("alice")).toBeVisible()
    await expectAddress("/overview")
  },
})

/** A return address on another host leads to the Overview page instead. */
export const ReturnToOtherHost = meta.story(leadsHome("//evil.example"))

/** A full URL as the return address leads to the Overview page instead. */
export const ReturnToFullUrl = meta.story(leadsHome("https://evil.example/"))

/** Browsers read a backslash as `/`, so a return address with one leads to the Overview page. */
export const ReturnWithBackslash = meta.story(leadsHome("/\\evil.example"))

/** Placeholder shapes while the app asks the server whether the browser is signed in. */
export const Checking = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(SESSION, never))
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading sign-in")).toBeVisible()
  },
})

/**
 * Signing in returns to the page the user asked for. The sign-in page leaves the history, so Back
 * does not show the form again.
 */
export const SignInReturns = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(signedOut, http.post(SESSION, alice))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expect(canvas.queryByText("Your session ended")).toBeNull()
    await signIn(canvas)
    await expect(await canvas.findByText("alice")).toBeVisible()
    await expectAddress("/instances")
    await expect(router.history.canGoBack()).toBe(false)
  },
})

let sessionChecks = 0

/**
 * The session ends while the user works: when the tab regains focus, the server no longer accepts
 * the session, and the sign-in page explains why it appears.
 */
export const SessionEndsWhileUsing = meta.story({
  beforeEach: ({ msw }) => {
    sessionChecks = 0
    msw.use(
      http.get(SESSION, () =>
        ++sessionChecks === 1 ? alice() : unauthorized()
      )
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("alice")).toBeVisible()
    window.dispatchEvent(new Event("visibilitychange"))
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
    await expectAddress("/sign-in?returnTo=%2Finstances")
  },
})

/**
 * The session ends while the user works: a page's own API request gets 401, and the sign-in page
 * replaces the app with the session-ended notice.
 */
export const OtherRequestEndsSession = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(INSTANCES, unauthorized))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
    await expectAddress("/sign-in?returnTo=%2Finstances")
  },
})

/**
 * A reverse proxy in front of the server refuses a page's request with its own HTML 401 page, as
 * Authelia does once its session expires: the session ends as for the server's own 401.
 */
export const ProxyRefusalEndsSession = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(INSTANCES, () =>
        HttpResponse.html("<html><body>401 Unauthorized</body></html>", {
          status: 401,
        })
      )
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
    await expectAddress("/sign-in?returnTo=%2Finstances")
  },
})

/** Sign out goes to the sign-in page, without the session-ended notice or a return address. */
export const SignOut = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expect(canvas.queryByText("Your session ended")).toBeNull()
    await expectAddress("/sign-in?signedOut=true")
  },
})

let singleSignOnStarts = 0

// A server with single sign-on only that asks the sign-in page to go straight to the provider
const automaticRedirect = [
  http.get(SIGN_IN_OPTIONS, () =>
    HttpResponse.json({ methods: ["oidc"], autoRedirect: true })
  ),
  http.post(SINGLE_SIGN_ON_START, () => {
    singleSignOnStarts++
    return HttpResponse.json({ authorizationUrl: "https://id.example.com/" })
  }),
]

/**
 * A signed-out visitor on a server that asks for an automatic redirect starts single sign-on as
 * the sign-in page opens. The provider here is unreachable, so the page stays in Storybook and
 * shows why.
 */
export const AutomaticRedirectOnLoad = meta.story({
  beforeEach: ({ msw }) => {
    singleSignOnStarts = 0
    msw.use(
      signedOut,
      automaticRedirect[0],
      http.post(SINGLE_SIGN_ON_START, () => {
        singleSignOnStarts++
        return problem(502, { title: "Bad Gateway" })
      })
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot reach the identity provider"
    )
    await expectAddress("/sign-in?returnTo=%2Finstances")
    await expect(singleSignOnStarts).toBe(1)
  },
})

/** Signing out stays on the sign-in page, even when the server asks for an automatic redirect. */
export const SignOutWithAutomaticRedirect = meta.story({
  beforeEach: ({ msw }) => {
    singleSignOnStarts = 0
    msw.use(...automaticRedirect)
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(
      await canvas.findByRole("button", { name: "Sign in with single sign-on" })
    ).toBeEnabled()
    await expectAddress("/sign-in?signedOut=true")
    await expect(singleSignOnStarts).toBe(0)
  },
})

/**
 * Reloading the page a sign-out led to stays on it: the app's memory of the sign-out is gone, but
 * the address still says the user signed out, so no automatic redirect signs them back in.
 */
export const ReloadAfterSignOutWithAutomaticRedirect = meta.story({
  parameters: { path: "/sign-in?signedOut=true" },
  beforeEach: ({ msw }) => {
    singleSignOnStarts = 0
    msw.use(signedOut, ...automaticRedirect)
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Sign in with single sign-on" })
    ).toBeEnabled()
    await expect(singleSignOnStarts).toBe(0)
  },
})

/**
 * The single sign-on callback failed: the sign-in page names the reason from its address and
 * does not redirect again.
 */
export const SingleSignOnReturnFailed = meta.story({
  parameters: { path: "/sign-in?returnTo=%2Finstances&error=notAllowed" },
  beforeEach: ({ msw }) => {
    singleSignOnStarts = 0
    msw.use(signedOut, ...automaticRedirect)
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "This account cannot sign in to Recyclarr"
    )
    await expect(singleSignOnStarts).toBe(0)
  },
})

/**
 * Sign out cannot reach the server: the app stays, with an alert that the user is still signed
 * in.
 */
export const SignOutFailed = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.delete(SESSION, () => HttpResponse.error()))
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "still signed in"
    )
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }))
    await waitFor(() => expect(canvas.queryByRole("alert")).toBeNull())
  },
})

/** A server that needs no sign-in: the app opens its pages with no user and no Sign out button. */
export const NoSignIn = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(noAuth, noSession)
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: "Instances" })
    ).toHaveAttribute("aria-current", "page")
    await expectAddress("/instances")
    await expect(canvas.queryByRole("button", { name: "Sign out" })).toBeNull()
    await expect(canvas.queryByText("alice")).toBeNull()
  },
})

/** On a server that needs no sign-in, the sign-in page goes on to its return address. */
export const NoSignInAtSignIn = meta.story({
  parameters: { path: "/sign-in?returnTo=%2Ffoo" },
  beforeEach: ({ msw }) => {
    msw.use(noAuth, noSession)
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expectAddress("/foo")
  },
})

let optionChecks = 0

/**
 * The server starts asking for sign-in while the app is open: a page's request gets 401, and the
 * sign-in form shows without the session-ended notice, because there was no session.
 */
export const SignInTurnedOn = meta.story({
  beforeEach: ({ msw }) => {
    optionChecks = 0
    msw.use(
      http.get(SIGN_IN_OPTIONS, () =>
        HttpResponse.json({
          methods: ++optionChecks === 1 ? ["none"] : ["local"],
        })
      ),
      signedOut,
      http.get(INSTANCES, unauthorized)
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expect(canvas.queryByText("Your session ended")).toBeNull()
    await expectAddress("/sign-in?returnTo=%2Finstances")
  },
})

/**
 * The session had already ended when the user signs out: the server refuses the request, and the
 * sign-in page shows with the session-ended notice.
 */
export const SignOutAfterSessionEnded = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.delete(SESSION, unauthorized))
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
  },
})
