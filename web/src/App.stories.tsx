import type { Meta, StoryObj } from "@storybook/react-vite"
import { createMemoryHistory } from "@tanstack/react-router"
import { delay, http, HttpResponse } from "msw"
import { expect, userEvent, waitFor } from "storybook/test"

import { useDiagnosticsList } from "@/api/generated/recyclarr"

import { App, createAppRouter, type AppRouter } from "./App"

const OPTIONS = "/api/v1/auth/sign-in-options"
const SESSION = "/api/v1/auth/session"
const DIAGNOSTICS = "/api/v1/diagnostics"

const unauthorized = () =>
  HttpResponse.json(
    { status: 401, title: "Unauthorized" },
    { status: 401, headers: { "Content-Type": "application/problem+json" } }
  )

const robert = () => HttpResponse.json({ username: "robert" })

const signInOptions = http.get(OPTIONS, () =>
  HttpResponse.json({ methods: ["local"] })
)
const signedIn = http.get(SESSION, robert)
const signedOut = http.get(SESSION, unauthorized)
const signOutSucceeds = http.delete(
  SESSION,
  () => new HttpResponse(null, { status: 204 })
)

// Each story's router starts at its `parameters.path`; play functions read its address from here
let router: AppRouter

const meta = {
  title: "App",
  parameters: {
    layout: "fullscreen",
    path: "/instances",
    msw: [signInOptions, signedIn, signOutSucceeds],
  },
  beforeEach: ({ parameters }) => {
    router = createAppRouter(
      createMemoryHistory({ initialEntries: [parameters.path as string] })
    )
  },
  render: () => <App router={router} />,
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

/** The address the app shows, once it settles on the expected one. */
async function expectAddress(href: string) {
  await waitFor(() => expect(router.state.location.href).toBe(href))
}

/**
 * A signed-in browser sees the Instances page at its own address, with the username in the
 * sidebar footer and the tab titled for the page.
 */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("robert")).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).toHaveAttribute("aria-current", "page")
    await waitFor(() => expect(document.title).toBe("Instances - Recyclarr"))
  },
}

/** The site root opens the Instances page. */
export const RootAddress: Story = {
  parameters: { path: "/" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("robert")).toBeVisible()
    await expectAddress("/instances")
  },
}

/** An address that is no page shows "Page not found" inside the app. */
export const UnknownAddress: Story = {
  parameters: { path: "/foo" },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expectAddress("/foo")
  },
}

/** Without a session, a page address goes to the sign-in page, which names it as the return. */
export const SignedOutRedirect: Story = {
  parameters: { msw: [signInOptions, signedOut] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expectAddress("/sign-in?returnTo=%2Finstances")
    await waitFor(() => expect(document.title).toBe("Sign in - Recyclarr"))
  },
}

/** A signed-in browser that opens the sign-in page goes on to its return address. */
export const SignedInAtSignIn: Story = {
  parameters: { path: "/sign-in?returnTo=%2Ffoo" },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expectAddress("/foo")
  },
}

type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"]

async function signIn(canvas: Canvas) {
  await userEvent.type(await canvas.findByLabelText("Username"), "robert")
  await userEvent.type(
    canvas.getByLabelText("Password"),
    "correct horse battery"
  )
  await userEvent.click(canvas.getByRole("button", { name: "Sign in" }))
}

/** Signing in with the given `returnTo` value leads to the Instances page. */
function leadsHome(returnTo: string): Story {
  return {
    parameters: {
      path: `/sign-in?returnTo=${encodeURIComponent(returnTo)}`,
      msw: [signInOptions, signedOut, http.post(SESSION, robert)],
    },
    play: async ({ canvas }) => {
      await signIn(canvas)
      await expect(await canvas.findByText("robert")).toBeVisible()
      await expectAddress("/instances")
    },
  }
}

/** A return address on another host leads to the Instances page instead. */
export const ReturnToOtherHost = leadsHome("//evil.example")

/** A full URL as the return address leads to the Instances page instead. */
export const ReturnToFullUrl = leadsHome("https://evil.example/")

/** Browsers read a backslash as `/`, so a return address with one leads to the Instances page. */
export const ReturnWithBackslash = leadsHome("/\\evil.example")

/** Placeholder shapes while the app asks the server whether the browser is signed in. */
export const Checking: Story = {
  parameters: {
    msw: [
      http.get(SESSION, async () => {
        await delay("infinite")
      }),
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading sign-in")).toBeVisible()
  },
}

/**
 * Signing in returns to the page the user asked for. The sign-in page leaves the history, so Back
 * does not show the form again.
 */
export const SignInReturns: Story = {
  parameters: {
    msw: [signInOptions, signedOut, http.post(SESSION, robert)],
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expect(canvas.queryByText("Your session ended")).toBeNull()
    await signIn(canvas)
    await expect(await canvas.findByText("robert")).toBeVisible()
    await expectAddress("/instances")
    await expect(router.history.canGoBack()).toBe(false)
  },
}

let sessionChecks = 0

/**
 * The session ends while the user works: when the tab regains focus, the server no longer accepts
 * the session, and the sign-in page explains why it appears.
 */
export const SessionEndsWhileUsing: Story = {
  beforeEach: () => {
    sessionChecks = 0
  },
  parameters: {
    msw: [
      signInOptions,
      http.get(SESSION, () =>
        ++sessionChecks === 1 ? robert() : unauthorized()
      ),
    ],
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("robert")).toBeVisible()
    window.dispatchEvent(new Event("visibilitychange"))
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
    await expectAddress("/sign-in?returnTo=%2Finstances")
  },
}

/**
 * Stands in for a page that loads data from the API. The story starts its request on click,
 * after the app shows the user as signed in.
 */
function OtherPageRequest() {
  const diagnostics = useDiagnosticsList({ query: { enabled: false } })
  return (
    <button type="button" onClick={() => void diagnostics.refetch()}>
      Load diagnostics
    </button>
  )
}

/**
 * The session ends while the user works: a page's own API request gets 401, and the sign-in page
 * replaces the app with the session-ended notice.
 */
export const OtherRequestEndsSession: Story = {
  decorators: [
    (Story) => (
      <>
        <OtherPageRequest />
        <Story />
      </>
    ),
  ],
  parameters: {
    msw: [signInOptions, signedIn, http.get(DIAGNOSTICS, unauthorized)],
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText("robert")).toBeVisible()
    await userEvent.click(
      canvas.getByRole("button", { name: "Load diagnostics" })
    )
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
  },
}

/** Sign out goes to the sign-in page, without the session-ended notice or a return address. */
export const SignOut: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expect(canvas.queryByText("Your session ended")).toBeNull()
    await expectAddress("/sign-in")
  },
}

/** Sign out cannot reach the server: the app stays, with an alert that the user is still signed in. */
export const SignOutFailed: Story = {
  parameters: {
    msw: [
      signInOptions,
      signedIn,
      http.delete(SESSION, () => HttpResponse.error()),
    ],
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
}

/**
 * The session had already ended when the user signs out: the server refuses the request, and the
 * sign-in page shows with the session-ended notice.
 */
export const SignOutAfterSessionEnded: Story = {
  parameters: {
    msw: [signInOptions, signedIn, http.delete(SESSION, unauthorized)],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
  },
}
