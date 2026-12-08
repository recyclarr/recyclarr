import { useEffect, useState, type ComponentProps, type ReactNode } from "react"
import addonA11y from "@storybook/addon-a11y"
import addonDocs from "@storybook/addon-docs"
import { DocsContainer } from "@storybook/addon-docs/blocks"
import addonThemes, { withThemeByClassName } from "@storybook/addon-themes"
import { definePreview } from "@storybook/react-vite"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { setupWorker, type SetupWorker } from "msw/browser"
import addonMsw from "msw-storybook-addon"
import { GLOBALS_UPDATED } from "storybook/internal/core-events"
import { themes } from "storybook/theming"

import { trackInputModality } from "../src/lib/input-modality"
import "../src/index.css"

trackInputModality()

const DEFAULT_THEME = "dark"

/** The theme selected in the toolbar, as carried in the preview URL (`globals=theme:light`). */
function themeFromUrl() {
  const globals = new URLSearchParams(location.search).get("globals") ?? ""
  const entry = globals.split(";").find((g) => g.startsWith("theme:"))
  return entry?.slice("theme:".length) || DEFAULT_THEME
}

/**
 * Docs pages use Storybook's own theme, which stays light by default, and the theme decorator only
 * runs on pages that render a story. This container follows the toolbar's theme itself and sets the
 * same "dark" class on <html>, so every docs page, including story-less guideline pages, matches
 * the selected mode.
 */
function ThemedDocsContainer(props: ComponentProps<typeof DocsContainer>) {
  const { channel } = props.context
  const [theme, setTheme] = useState(themeFromUrl)

  useEffect(() => {
    const onGlobals = (payload: { globals: { theme?: string } }) =>
      setTheme(payload.globals.theme || DEFAULT_THEME)
    channel.on(GLOBALS_UPDATED, onGlobals)
    return () => channel.off(GLOBALS_UPDATED, onGlobals)
  }, [channel])

  const dark = theme === "dark"
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
  }, [dark])

  return <DocsContainer {...props} theme={dark ? themes.dark : themes.light} />
}

let worker: Promise<SetupWorker> | undefined

/**
 * Starts the mock API once and shares it. msw-storybook-addon 3.0.3 starts a worker per story when
 * a docs page renders several stories at once, and every start after the first throws
 * (mswjs/msw-storybook-addon#204). Remove this once a release shares the start itself.
 */
function startMockApi() {
  worker ??= (async () => {
    const started = setupWorker()
    // Requests no handler answers pass through: assets load, and an unmocked API call fails
    // through the dev server's proxy, where test runs report it
    await started.start({ quiet: true, onUnhandledFrame: "bypass" })
    return started
  })()
  return worker
}

function StoryQueryClient(props: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  )
  return (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  )
}

export default definePreview({
  // A docs page per component, where its usage notes appear
  tags: ["autodocs"],
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: { container: ThemedDocsContainer },
    // An accessibility violation fails the story's test
    a11y: { test: "error" },
  },
  decorators: [
    // A fresh cache per story, so one story's API responses never show in another. Failed
    // requests are not retried, so error states render at once.
    (Story) => (
      <StoryQueryClient>
        <Story />
      </StoryQueryClient>
    ),
    // Same light/dark mechanism as the app: the "dark" class on <html>
    withThemeByClassName({
      themes: { light: "", dark: "dark" },
      defaultTheme: DEFAULT_THEME,
      parentSelector: "html",
    }),
  ],
  // addonMsw: a component that calls the API gets its responses from `msw.use()` in `beforeEach`
  addons: [addonA11y(), addonDocs(), addonThemes(), addonMsw(startMockApi)],
})
