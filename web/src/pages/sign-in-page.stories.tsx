import type { StoryContext } from "@storybook/react-vite"
import { delay, http, HttpResponse } from "msw"
import { expect, fn, waitFor } from "storybook/test"

import preview from "../../.storybook/preview"
import { SignInPage } from "./sign-in-page"

const OPTIONS = "/api/v1/auth/sign-in-options"
const SESSION = "/api/v1/auth/session"

const localSignIn = http.get(OPTIONS, () =>
  HttpResponse.json({ methods: ["local"] })
)

function problem(status: number, title: string, headers?: HeadersInit) {
  return HttpResponse.json(
    { status, title },
    {
      status,
      headers: { "Content-Type": "application/problem+json", ...headers },
    }
  )
}

const meta = preview.meta({
  component: SignInPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      // Stories answer the same requests differently, so each needs its own frame and mock API
      story: { inline: false, height: "720px" },
    },
  },
  beforeEach: ({ msw }) => {
    msw.use(
      localSignIn,
      http.post(SESSION, () => HttpResponse.json({ username: "robert" }))
    )
  },
  args: { onSignedIn: fn() },
})

/** The empty form, ready for a username and password. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toHaveValue("")
    await expect(canvas.getByLabelText("Password")).toHaveValue("")
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeEnabled()
  },
})

/** Placeholder shapes while the page asks the server which sign-in methods are on. */
export const Checking = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(OPTIONS, async () => {
        await delay("infinite")
      })
    )
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading sign-in")).toBeVisible()
  },
})

/** The server cannot be reached: an alert replaces the form, with Retry. */
export const LoadFailed = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(OPTIONS, () => HttpResponse.error()))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Cannot load sign-in")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled()
  },
})

/** Signing in with empty fields names each missing field under it. */
export const MissingFields = meta.story({
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Sign in" })
    )
    await expect(canvas.getByLabelText("Username")).toHaveAccessibleDescription(
      "Enter your username"
    )
    await expect(canvas.getByLabelText("Password")).toHaveAccessibleDescription(
      "Enter your password"
    )
    await expect(args.onSignedIn).not.toHaveBeenCalled()
  },
})

/** The eye button shows the typed password. */
export const PasswordShown = meta.story({
  play: async ({ canvas, userEvent }) => {
    const password = await canvas.findByLabelText("Password")
    await userEvent.type(password, "correct horse battery")
    await userEvent.click(canvas.getByRole("button", { name: "Show password" }))
    await expect(password).toHaveAttribute("type", "text")
  },
})

async function submit(
  canvas: StoryContext["canvas"],
  userEvent: StoryContext["userEvent"]
) {
  await userEvent.type(await canvas.findByLabelText("Username"), "robert")
  await userEvent.type(
    canvas.getByLabelText("Password"),
    "correct horse battery"
  )
  await userEvent.click(canvas.getByRole("button", { name: "Sign in" }))
}

/** While the server checks the credentials, Sign in is disabled and shows a spinner. */
export const SigningIn = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post(SESSION, async () => {
        await delay("infinite")
      })
    )
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeDisabled()
  },
})

/** Signing in with the right credentials hands the session to the app. */
export const SignedIn = meta.story({
  play: async ({ canvas, args, userEvent }) => {
    await submit(canvas, userEvent)
    await waitFor(() =>
      expect(args.onSignedIn).toHaveBeenCalledWith({ username: "robert" })
    )
  },
})

/** Wrong credentials: one alert that does not say which field is wrong; the fields keep values. */
export const WrongCredentials = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.post(SESSION, () => problem(401, "Unauthorized")))
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The username or password is wrong"
    )
    await expect(canvas.getByLabelText("Username")).toHaveValue("robert")
  },
})

/** The failed sign-in limit is reached: the alert says to wait. */
export const TooManyAttempts = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(
      http.post(SESSION, () =>
        problem(429, "Too Many Requests", { "Retry-After": "42" })
      )
    )
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Wait a minute"
    )
  },
})

/** The server stopped answering after the page loaded. */
export const SubmitUnreachable = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.post(SESSION, () => HttpResponse.error()))
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
  },
})

/** No sign-in method is on: the page says which variables to set, and shows no form. */
export const NotConfigured = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(OPTIONS, () => HttpResponse.json({ methods: [] })))
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Sign-in is not set up" })
    ).toBeVisible()
    await expect(canvas.queryByLabelText("Username")).toBeNull()
  },
})

/** The session ended while the user worked: a notice above the form explains why. */
export const SessionEnded = meta.story({
  args: { sessionEnded: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
  },
})
