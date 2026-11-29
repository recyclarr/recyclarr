import type { Meta, StoryObj } from "@storybook/react-vite"
import { delay, http, HttpResponse } from "msw"
import { expect, waitFor } from "storybook/test"

import { useDiagnosticsList } from "@/api/generated/recyclarr"

import { App } from "./App"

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

const meta = {
  component: App,
  parameters: {
    layout: "fullscreen",
    msw: [signInOptions, signedIn, signOutSucceeds],
  },
} satisfies Meta<typeof App>

export default meta
type Story = StoryObj<typeof meta>

/** A signed-in browser sees the app, with the username in the sidebar footer. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("robert")).toBeVisible()
  },
}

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

/** Without a session the sign-in page shows; signing in opens the app in its place. */
export const SignedOutThenIn: Story = {
  parameters: {
    msw: [signInOptions, signedOut, http.post(SESSION, robert)],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByLabelText("Username"), "robert")
    await userEvent.type(
      canvas.getByLabelText("Password"),
      "correct horse battery"
    )
    await expect(canvas.queryByText("Your session ended")).toBeNull()
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }))
    await expect(await canvas.findByText("robert")).toBeVisible()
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

/** Sign out returns to the sign-in page, without the session-ended notice. */
export const SignOut: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign out" })
    )
    await expect(await canvas.findByLabelText("Username")).toBeVisible()
    await expect(canvas.queryByText("Your session ended")).toBeNull()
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
