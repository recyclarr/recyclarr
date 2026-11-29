import { useEffect, useState, type ComponentProps, type ReactNode } from "react"
import type { Preview } from "@storybook/react-vite"
import { DocsContainer } from "@storybook/addon-docs/blocks"
import { withThemeByClassName } from "@storybook/addon-themes"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { mswLoader } from "msw-storybook-addon/csf3"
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

function StoryQueryClient(props: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  )
  return (
    <QueryClientProvider client={client}>{props.children}</QueryClientProvider>
  )
}

const preview: Preview = {
  // A docs page per component, where its usage notes appear
  tags: ["autodocs"],
  // Pages that call the API get their responses from each story's `parameters.msw` handlers
  loaders: [mswLoader()],
  // The docs table otherwise expands ReactNode into its full TypeScript union
  argTypes: {
    children: { table: { type: { summary: "ReactNode" } } },
  },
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
}

export default preview
