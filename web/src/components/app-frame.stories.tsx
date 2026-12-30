import { http, HttpResponse } from "msw"
import { expect, fn, waitFor, within } from "storybook/test"

import {
  finishedJob,
  JOB_ID,
  PARTIAL_RESULTS,
  serving,
} from "@/lib/sample-syncs"
import { answering, DIAGNOSTICS, INSTANCES } from "@/lib/story-api"
import { shown } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, instanceHref, NAV, navWithInstance } from "@/navigation"
import { InstancesPage } from "@/pages/instances/instances-page"
import { SyncResultsPage } from "@/pages/sync-results/sync-results-page"

import preview from "../../.storybook/preview"
import { AppFrame } from "./app-frame"
import { PageHeader } from "./page-header"

const meta = preview.meta({
  component: AppFrame,
  decorators: [withStoryRouter],
  parameters: {
    layout: "fullscreen",
    docs: {
      // The sidebar is fixed to the window edge, and the sample page calls the mock API, so each
      // story needs its own frame
      story: { inline: false, height: "720px" },
    },
  },
  // The sample page's requests: no instances yet
  beforeEach: answering(
    http.get(INSTANCES, () => HttpResponse.json({ instances: [] })),
    http.get(DIAGNOSTICS, () => HttpResponse.json({ diagnostics: [] }))
  ),
  args: {
    nav: NAV,
    home: HOME,
    currentHref: "/instances",
    children: <InstancesPage onOpenInstanceChange={fn()} />,
  },
  // Page content and icon components cannot be edited as raw data
  argTypes: {
    children: { control: false },
    nav: { control: false },
    back: { control: false },
  },
})

/**
 * The sidebar marks the page the user is on. Use the viewport button in the toolbar to see the
 * phone layout, where the sidebar opens from a menu button.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).toHaveAttribute("aria-current", "page")
  },
})

/**
 * A page outside the sidebar, reached from Overview: a link above the title leads back there, and
 * the sidebar marks Sync history, the item whose address the page's address starts with, as the
 * section the user is in rather than the current page.
 */
export const WithBackLink = meta.story({
  beforeEach: serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
  args: {
    currentHref: `/syncs/${JOB_ID}`,
    back: { title: "Overview", href: "/overview", onBack: fn() },
    children: <SyncResultsPage jobId={JOB_ID} onInstanceChange={fn()} />,
  },
  play: async ({ canvas, args, userEvent }) => {
    await canvas.findAllByRole("heading", { level: 2 })
    await expect(
      canvas.getByRole("link", { name: "Sync history" })
    ).toHaveAttribute("aria-current", "true")
    await expect(
      canvas.queryAllByRole("link", { current: "page" })
    ).toHaveLength(0)
    await userEvent.click(
      canvas.getByRole("link", { name: "Back to Overview" })
    )
    await expect(args.back?.onBack).toHaveBeenCalled()
  },
})

const openInstance = {
  nav: navWithInstance("radarr-4k"),
  currentHref: instanceHref("radarr-4k"),
  children: <PageHeader title="radarr-4k" />,
}

/** An open instance: the sidebar lists it and its pages under Instances, and no other instance. */
export const OpenInstance = meta.story({
  args: openInstance,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "radarr-4k" })
    ).toHaveAttribute("aria-current", "page")
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).not.toHaveAttribute("aria-current")
  },
})

/** One of the open instance's pages, marked in the sidebar. */
export const InstanceSection = meta.story({
  args: {
    ...openInstance,
    currentHref: instanceHref("radarr-4k", "custom-formats"),
    children: <PageHeader title="Custom Formats" />,
  },
})

/**
 * A page below one of the instance's pages, such as a profile: the sidebar marks the page it
 * belongs to, and the back link leads there.
 */
export const BelowInstanceSection = meta.story({
  args: {
    ...openInstance,
    currentHref: `${instanceHref("radarr-4k", "quality-profiles")}/hd`,
    back: {
      title: "Quality Profiles",
      href: instanceHref("radarr-4k", "quality-profiles"),
      onBack: fn(),
    },
    children: <PageHeader title="HD Bluray + WEB" />,
  },
})

/** The sidebar marks only the closest page: as the current page, or as the owner of a page below. */
export const ClosestPageMarked = meta.story({
  tags: ["behavior"],
  args: BelowInstanceSection.input.args,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Quality Profiles" })
    ).toHaveAttribute("aria-current", "true")
    for (const name of ["Instances", "radarr-4k", "General"]) {
      await expect(canvas.getByRole("link", { name })).not.toHaveAttribute(
        "aria-current"
      )
    }
  },
})

/** On a phone, the menu button opens the sidebar over the page. */
export const PhoneMenu = meta.story({
  args: openInstance,
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Toggle navigation" })
    )
    await shown(within(document.body).findByRole("dialog"))
  },
})

/** On a phone, picking a page in the menu closes the menu so that page shows. */
export const PhoneMenuClosesOnNavigation = meta.story({
  tags: ["behavior"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Toggle navigation" })
    )
    const menu = await within(document.body).findByRole("dialog")
    await userEvent.click(within(menu).getByRole("link", { name: "Overview" }))
    await waitFor(() =>
      expect(within(document.body).queryByRole("dialog")).toBeNull()
    )
  },
})

/** On a phone, the Recyclarr logo in the menu also closes the menu. */
export const PhoneMenuClosesOnLogo = meta.story({
  tags: ["behavior"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Toggle navigation" })
    )
    const menu = await within(document.body).findByRole("dialog")
    await userEvent.click(within(menu).getByRole("link", { name: "Recyclarr" }))
    await waitFor(() =>
      expect(within(document.body).queryByRole("dialog")).toBeNull()
    )
  },
})

/** A page under a sidebar item's address marks that item, its owner. */
export const OwnerMarked = meta.story({
  tags: ["behavior"],
  args: { currentHref: "/instances/radarr-4k" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).toHaveAttribute("aria-current", "true")
    await expect(
      canvas.getByRole("link", { name: "Overview" })
    ).not.toHaveAttribute("aria-current")
  },
})

const signedIn = { username: "alice", onSignOut: fn() }

/** The sidebar footer names the signed-in user and offers Sign out. */
export const SignedIn = meta.story({
  args: { user: signedIn },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText("alice")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Sign out" }))
    await expect(args.user?.onSignOut).toHaveBeenCalled()
  },
})

/** While signing out, the button is disabled and shows a spinner. */
export const SigningOut = meta.story({
  tags: ["behavior"],
  args: { user: { ...signedIn, signingOut: true } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Sign out" })
    ).toBeDisabled()
  },
})

/**
 * Sign-out could not reach the server: an alert above the page says the user is still signed in.
 */
export const SignOutFailed = meta.story({
  args: {
    user: { ...signedIn, signOutFailed: true, onDismissSignOutFailure: fn() },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("still signed in")
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }))
    await expect(args.user?.onDismissSignOutFailure).toHaveBeenCalled()
  },
})
