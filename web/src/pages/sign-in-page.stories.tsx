import type { StoryContext } from "@storybook/react-vite"
import { http, HttpResponse } from "msw"
import { expect, fn, waitFor } from "storybook/test"

import {
  never,
  problem,
  SESSION,
  SIGN_IN_OPTIONS,
  SINGLE_SIGN_ON_START,
} from "@/lib/story-api"

import preview from "../../.storybook/preview"
import { SignInPage } from "./sign-in-page"

const localSignIn = http.get(SIGN_IN_OPTIONS, () =>
  HttpResponse.json({ methods: ["local"] })
)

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
      http.post(SESSION, () => HttpResponse.json({ username: "alice" })),
      startSucceeds
    )
  },
  // Opening the provider would leave Storybook; stories check the address instead
  args: { onSignedIn: fn(), openProvider: fn() },
})

/** The empty form, ready for a username and password, under the title alone. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Username")).toHaveValue("")
    await expect(canvas.getByLabelText("Password")).toHaveValue("")
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeEnabled()
    // The card's header holds the title and nothing under it
    const title = canvas.getByRole("heading", { level: 1, name: "Sign in" })
    await expect(title.closest('[data-slot="card-header"]')).toHaveTextContent(
      /^Sign in$/
    )
  },
})

/** Placeholder shapes while the page asks the server which sign-in methods are on. */
export const Checking = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(SIGN_IN_OPTIONS, never))
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading sign-in")).toBeVisible()
  },
})

/** The server cannot be reached: an alert replaces the form, with Try again. */
export const LoadFailed = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(SIGN_IN_OPTIONS, () => HttpResponse.error()))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Cannot load sign-in")).toBeVisible()
    await expect(
      canvas.getByRole("button", { name: "Try again" })
    ).toBeEnabled()
  },
})

// A reverse proxy's own HTML refusal, as Authelia sends once its session expires
const proxyRefusal = () =>
  HttpResponse.html("<html><body>401 Unauthorized</body></html>", {
    status: 401,
  })

/**
 * A reverse proxy answers instead of the server: the alert says so, with the status, and says to
 * reload the page, so the proxy can show its own sign-in.
 */
export const LoadAnsweredByProxy = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(http.get(SIGN_IN_OPTIONS, proxyRefusal))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Cannot load sign-in")).toBeVisible()
    await expect(
      canvas.getByText(/reverse proxy, answered instead of it \(HTTP 401\)/)
    ).toBeVisible()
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
  tags: ["behavior"],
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
  await userEvent.type(await canvas.findByLabelText("Username"), "alice")
  await userEvent.type(
    canvas.getByLabelText("Password"),
    "correct horse battery"
  )
  await userEvent.click(canvas.getByRole("button", { name: "Sign in" }))
}

/** While the server checks the credentials, Sign in is disabled and shows a spinner. */
export const SigningIn = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(http.post(SESSION, never))
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeDisabled()
  },
})

/** Signing in with the right credentials hands the session to the app. */
export const SignedIn = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, args, userEvent }) => {
    await submit(canvas, userEvent)
    await waitFor(() =>
      expect(args.onSignedIn).toHaveBeenCalledWith({ username: "alice" })
    )
  },
})

/** Wrong credentials: one alert that does not say which field is wrong; the fields keep values. */
export const WrongCredentials = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.post(SESSION, () => problem(401, { title: "Unauthorized" })))
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The username or password is wrong"
    )
    await expect(canvas.getByLabelText("Username")).toHaveValue("alice")
  },
})

/** The failed sign-in limit is reached: the alert says to wait. */
export const TooManyAttempts = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      http.post(SESSION, () =>
        problem(429, { title: "Too Many Requests" }, { "Retry-After": "42" })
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
  tags: ["behavior"],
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

/**
 * A reverse proxy refuses the sign-in with its own 401 page: the alert names the proxy instead of
 * saying the username or password is wrong.
 */
export const SubmitAnsweredByProxy = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(http.post(SESSION, proxyRefusal))
  },
  play: async ({ canvas, userEvent }) => {
    await submit(canvas, userEvent)
    const alert = await canvas.findByRole("alert")
    await expect(alert).toHaveTextContent("Cannot sign in")
    await expect(alert).toHaveTextContent("reverse proxy")
  },
})

/** No sign-in method is on: the page names the variables for each method, and shows no form. */
export const NotConfigured = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(http.get(SIGN_IN_OPTIONS, () => HttpResponse.json({ methods: [] })))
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

const singleSignOnOnly = http.get(SIGN_IN_OPTIONS, () =>
  HttpResponse.json({ methods: ["oidc"], autoRedirect: false })
)

const localAndSingleSignOn = http.get(SIGN_IN_OPTIONS, () =>
  HttpResponse.json({ methods: ["local", "oidc"], autoRedirect: false })
)

const PROVIDER_URL = "https://id.example.com/authorize?state=abc"

// The start request's body, for the story that checks what the page sends
let startBody: unknown

const startSucceeds = http.post(SINGLE_SIGN_ON_START, async ({ request }) => {
  startBody = await request.json()
  return HttpResponse.json({ authorizationUrl: PROVIDER_URL })
})

const startFails = (status: number, title: string) =>
  http.post(SINGLE_SIGN_ON_START, () => problem(status, { title }))

const singleSignOnButton = (canvas: StoryContext["canvas"]) =>
  canvas.findByRole("button", { name: "Sign in with single sign-on" })

async function startSingleSignOn(
  canvas: StoryContext["canvas"],
  userEvent: StoryContext["userEvent"]
) {
  await userEvent.click(await singleSignOnButton(canvas))
}

/** Only single sign-on is on: one main button, and no form. */
export const SingleSignOnOnly = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(singleSignOnOnly)
  },
  play: async ({ canvas, args }) => {
    await expect(await singleSignOnButton(canvas)).toBeEnabled()
    await expect(canvas.queryByLabelText("Username")).toBeNull()
    await expect(args.openProvider).not.toHaveBeenCalled()
  },
})

/** Both methods are on: the form keeps the main button; single sign-on follows an "or" line. */
export const LocalAndSingleSignOn = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(localAndSingleSignOn)
  },
  play: async ({ canvas }) => {
    await expect(await singleSignOnButton(canvas)).toBeEnabled()
    await expect(canvas.getByLabelText("Username")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeEnabled()
    await expect(canvas.getByText("or")).toBeVisible()
  },
})

/**
 * Single sign-on sends the return address to the server and opens the provider address it answers
 * with; the button stays busy while the browser leaves.
 */
export const OpensIdentityProvider = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    startBody = undefined
    msw.use(singleSignOnOnly)
  },
  args: { returnTo: "/instances" },
  play: async ({ canvas, args, userEvent }) => {
    await startSingleSignOn(canvas, userEvent)
    await waitFor(() =>
      expect(args.openProvider).toHaveBeenCalledWith(PROVIDER_URL)
    )
    await expect(startBody).toEqual({ returnTo: "/instances" })
    await expect(await singleSignOnButton(canvas)).toBeDisabled()
  },
})

/** The server asks for an automatic redirect: the page starts single sign-on as it opens. */
export const AutomaticRedirect = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(SIGN_IN_OPTIONS, () =>
        HttpResponse.json({ methods: ["oidc"], autoRedirect: true })
      )
    )
  },
  play: async ({ args }) => {
    await waitFor(() => expect(args.openProvider).toHaveBeenCalledOnce())
  },
})

/** After a failed return from the provider, the page stays put instead of redirecting again. */
export const NoAutomaticRedirectAfterFailure = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(SIGN_IN_OPTIONS, () =>
        HttpResponse.json({ methods: ["oidc"], autoRedirect: true })
      )
    )
  },
  args: { callbackError: "failed" },
  play: async ({ canvas, args }) => {
    await expect(await canvas.findByRole("alert")).toBeVisible()
    await expect(args.openProvider).not.toHaveBeenCalled()
  },
})

/** After the user signs out, the page stays put instead of signing them straight back in. */
export const NoAutomaticRedirectAfterSignOut = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(SIGN_IN_OPTIONS, () =>
        HttpResponse.json({ methods: ["oidc"], autoRedirect: true })
      )
    )
  },
  args: { signedOutByUser: true },
  play: async ({ canvas, args }) => {
    await expect(await singleSignOnButton(canvas)).toBeEnabled()
    await expect(args.openProvider).not.toHaveBeenCalled()
  },
})

/**
 * While the server prepares the provider address, the single sign-on button is disabled and shows
 * a spinner; the form stays usable. An automatic redirect on load looks the same.
 */
export const StartingSingleSignOn = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(localAndSingleSignOn, http.post(SINGLE_SIGN_ON_START, never))
  },
  play: async ({ canvas, userEvent }) => {
    await startSingleSignOn(canvas, userEvent)
    await expect(await singleSignOnButton(canvas)).toBeDisabled()
    await expect(canvas.getByLabelText("Username")).toBeEnabled()
  },
})

/** The server cannot reach the identity provider. */
export const ProviderUnreachable = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(localAndSingleSignOn, startFails(502, "Bad Gateway"))
  },
  play: async ({ canvas, userEvent }) => {
    await startSingleSignOn(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot reach the identity provider"
    )
    await expect(await singleSignOnButton(canvas)).toBeEnabled()
  },
})

/**
 * A reverse proxy answers the single sign-on start with its own 502 page: the alert names the
 * proxy, not the identity provider, since the server never answered.
 */
export const SingleSignOnAnsweredByProxy = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      localAndSingleSignOn,
      http.post(SINGLE_SIGN_ON_START, () =>
        HttpResponse.html("<html><body>502 Bad Gateway</body></html>", {
          status: 502,
        })
      )
    )
  },
  play: async ({ canvas, userEvent }) => {
    await startSingleSignOn(canvas, userEvent)
    const alert = await canvas.findByRole("alert")
    await expect(alert).toHaveTextContent("Cannot sign in")
    await expect(alert).toHaveTextContent("HTTP 502")
    await expect(alert).not.toHaveTextContent("identity provider")
  },
})

/** The server holds too many unfinished single sign-ons. */
export const TooManySignInsInProgress = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(localAndSingleSignOn, startFails(429, "Too Many Requests"))
  },
  play: async ({ canvas, userEvent }) => {
    await startSingleSignOn(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Too many sign-ins are in progress"
    )
  },
})

/** The Recyclarr server stopped answering after the page loaded. */
export const SingleSignOnServerUnreachable = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      localAndSingleSignOn,
      http.post(SINGLE_SIGN_ON_START, () => HttpResponse.error())
    )
  },
  play: async ({ canvas, userEvent }) => {
    await startSingleSignOn(canvas, userEvent)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
  },
})

/** The provider sent the browser back without signing the user in. */
export const ProviderRefused = meta.story({
  beforeEach: ({ msw }) => {
    msw.use(singleSignOnOnly)
  },
  args: { callbackError: "denied" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The identity provider did not sign you in"
    )
  },
})

/** The sign-in took too long, or the browser that returned is not the one that started it. */
export const SignInExpired = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(singleSignOnOnly)
  },
  args: { callbackError: "expired" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The sign-in expired or started in another browser"
    )
  },
})

/** The provider signed in an account the server does not allow; the page never names the right one. */
export const AccountNotAllowed = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(singleSignOnOnly)
  },
  args: { callbackError: "notAllowed" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "This account cannot sign in to Recyclarr"
    )
  },
})

/** The server could not finish the sign-in, or gave a reason the page does not know. */
export const SignInFailed = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(singleSignOnOnly)
  },
  args: { callbackError: "a-reason-from-a-newer-server" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Recyclarr could not complete the sign-in"
    )
  },
})

/** The session ended while the user worked, on a server with single sign-on only. */
export const SingleSignOnSessionEnded = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(singleSignOnOnly)
  },
  args: { sessionEnded: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Your session ended")).toBeVisible()
    await expect(await singleSignOnButton(canvas)).toBeEnabled()
  },
})
