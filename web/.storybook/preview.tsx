import { useEffect, useState, type ComponentProps } from "react"
import type { Preview } from "@storybook/react-vite"
import { DocsContainer } from "@storybook/addon-docs/blocks"
import { withThemeByClassName } from "@storybook/addon-themes"
import { themes } from "storybook/theming"

import { trackInputModality } from "../src/lib/input-modality"
import "../src/index.css"

trackInputModality()

function isDarkMode() {
  return document.documentElement.classList.contains("dark")
}

/**
 * Docs pages use Storybook's own theme, which stays light by default. This container follows the
 * "dark" class that the theme toolbar puts on <html>, so docs pages match the selected mode.
 */
function ThemedDocsContainer(props: ComponentProps<typeof DocsContainer>) {
  const [dark, setDark] = useState(isDarkMode)

  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDarkMode()))
    observer.observe(document.documentElement, { attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  return <DocsContainer {...props} theme={dark ? themes.dark : themes.light} />
}

const preview: Preview = {
  // A docs page per component, where its usage notes appear
  tags: ["autodocs"],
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
  },
  decorators: [
    // Same light/dark mechanism as the app: the "dark" class on <html>
    withThemeByClassName({
      themes: { light: "", dark: "dark" },
      defaultTheme: "dark",
      parentSelector: "html",
    }),
  ],
}

export default preview
