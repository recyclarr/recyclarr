import {
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import addonA11y from "@storybook/addon-a11y"
import addonDocs from "@storybook/addon-docs"
import { DocsContainer } from "@storybook/addon-docs/blocks"
import { definePreview } from "@storybook/react-vite"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { http, HttpResponse } from "msw"
import { setupWorker, type SetupWorker } from "msw/browser"
import addonMsw from "msw-storybook-addon"
import { GLOBALS_UPDATED } from "storybook/internal/core-events"
import { configure } from "storybook/test"
import { themes } from "storybook/theming"

import { providerDataProblem } from "../src/api/provider-data"
import { queryRetryDelay } from "../src/api/query-retry"
import { trackInputModality } from "../src/lib/input-modality"
import "../src/index.css"

trackInputModality()

// `waitFor` and `findBy*` end as soon as they succeed, so a long limit costs time only when a story
// fails. The default of one second is too short for CI, which runs many stories at once.
configure({ asyncUtilTimeout: 10_000 })

/**
 * Applies the toolbar's theme the way the app does: the "dark" class on <html>. preview-head.html
 * sets it for the first paint; this keeps it current. It runs before the browser paints and before
 * the story's own effects and `play` function, so a story that switches themes itself is not
 * overridden. Storybook's theme addon applies its class only after `play` and all animations end,
 * which showed the wrong theme until then.
 */
function useThemeClass(theme: string) {
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark")
  }, [theme])
}

function StoryTheme(props: { theme: string; children: ReactNode }) {
  useThemeClass(props.theme)
  return props.children
}

type GlobalsUpdate = { globals: { theme: string } }

/**
 * Docs pages use Storybook's own theme, which stays light by default, and decorators only run on
 * pages that render a story. This container follows the toolbar's theme itself, so every docs page,
 * including story-less guideline pages, matches the selected mode.
 */
function ThemedDocsContainer(props: ComponentProps<typeof DocsContainer>) {
  const { channel } = props.context
  // Storybook sends the globals before it renders each page
  const [theme, setTheme] = useState(() => {
    const [update] = channel.last(GLOBALS_UPDATED) as [GlobalsUpdate]
    return update.globals.theme
  })

  useEffect(() => {
    const onGlobals = (update: GlobalsUpdate) => setTheme(update.globals.theme)
    channel.on(GLOBALS_UPDATED, onGlobals)
    return () => channel.off(GLOBALS_UPDATED, onGlobals)
  }, [channel])

  useThemeClass(theme)

  return (
    <DocsContainer
      {...props}
      theme={theme === "dark" ? themes.dark : themes.light}
    />
  )
}

let worker: Promise<SetupWorker> | undefined

/**
 * Starts the mock API once and shares it. msw-storybook-addon 3.0.3 starts a worker per story when
 * a docs page renders several stories at once, and every start after the first throws
 * (mswjs/msw-storybook-addon#204). Remove this once a release shares the start itself.
 */
function startMockApi() {
  worker ??= (async () => {
    // An unmocked API call fails here. Passed on, it would reach a running Recyclarr server through
    // the dev server's proxy, and its "not signed in" answer sends the story to the sign-in page.
    const started = setupWorker(
      http.all("/api/*", ({ request }) => {
        console.error(`No mock for ${request.method} ${request.url}`)
        return new HttpResponse(null, { status: 500 })
      })
    )
    // Other requests no handler answers, such as assets, pass through
    await started.start({ quiet: true, onUnhandledFrame: "bypass" })
    return started
  })()
  return worker
}

function StoryQueryClient(props: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (_, error) => providerDataProblem(error) !== undefined,
            retryDelay: queryRetryDelay,
          },
        },
      })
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
    // requests are not retried, so error states render at once; only the wait for provider data
    // works as in the app.
    (Story) => (
      <StoryQueryClient>
        <Story />
      </StoryQueryClient>
    ),
    (Story, { globals }) => (
      <StoryTheme theme={globals.theme}>
        <Story />
      </StoryTheme>
    ),
  ],
  // The toolbar's theme button (manager.tsx) changes this. preview-head.html assumes this default.
  initialGlobals: { theme: "dark" },
  // addonMsw: a component that calls the API gets its responses from `msw.use()` in `beforeEach`
  addons: [addonA11y(), addonDocs(), addonMsw(startMockApi)],
})
