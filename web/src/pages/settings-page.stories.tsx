import type { ComponentType } from "react"
import type { Decorator } from "@storybook/react-vite"
import { http, HttpResponse } from "msw"
import { expect } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import { never, problem, SERVER } from "@/lib/story-api"
import { withStoryRouter } from "@/lib/story-router"
import { ThemeProvider, type Theme } from "@/lib/theme-provider"
import { HOME, NAV } from "@/navigation"

import preview from "../../.storybook/preview"
import { SettingsPage } from "./settings-page"

// Kept apart from the app's own key, so a choice made in a story never changes another story
const STORAGE_KEY = "story-settings-theme"

const VERSION = "9.0.0-alpha.1+12.Branch.master.Sha.abc123"

// Starts in the toolbar's theme; picking another theme recolors the story as it would the app.
const withThemeProvider: Decorator = (Story, { globals }) => {
  const theme = globals.theme as Theme
  return (
    <ThemeProvider key={theme} defaultTheme={theme} storageKey={STORAGE_KEY}>
      <Story />
    </ThemeProvider>
  )
}

const meta = preview.meta({
  component: SettingsPage,
  parameters: {
    layout: "fullscreen",
    // The sidebar is fixed to the window edge, so each story needs its own frame
    docs: { story: { inline: false, height: "720px" } },
  },
  beforeEach: ({ msw }) => {
    localStorage.removeItem(STORAGE_KEY)
    msw.use(http.get(SERVER, () => HttpResponse.json({ version: VERSION })))
  },
  decorators: [
    withThemeProvider,
    (Story: ComponentType) => (
      <AppFrame nav={NAV} home={HOME} currentHref="/settings">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

/**
 * The theme in use is selected; picking another applies it at once and keeps it in this browser,
 * with no Save button, as the line under Appearance says. About has only its heading, the
 * server's version, and links that each open in a new tab.
 */
export const Default = meta.story({
  play: async ({ canvas, globals, userEvent }) => {
    await expect(
      await canvas.findByText(
        "Version 9.0.0-alpha.1 (build 12.Branch.master.Sha.abc123)"
      )
    ).toBeVisible()
    const headingBlock = (name: string) =>
      canvas.getByRole("heading", { level: 2, name }).parentElement
    await expect(headingBlock("Appearance")).toHaveTextContent(
      "Changes apply right away and are kept only in this browser."
    )
    await expect(headingBlock("About")).toHaveTextContent(/^About$/)

    const current = globals.theme === "light" ? "Light" : "Dark"
    const other = current === "Light" ? "Dark" : "Light"
    await expect(canvas.getByRole("radio", { name: current })).toBeChecked()

    await userEvent.click(canvas.getByRole("radio", { name: other }))
    await expect(canvas.getByRole("radio", { name: other })).toBeChecked()
    await expect(document.documentElement).toHaveClass(other.toLowerCase())
    await expect(localStorage.getItem(STORAGE_KEY)).toBe(other.toLowerCase())
    await expect(canvas.queryByRole("button", { name: "Save" })).toBeNull()

    for (const [name, href] of [
      ["Documentation", "https://recyclarr.dev/"],
      ["GitHub", "https://github.com/recyclarr/recyclarr"],
      ["Discord", "https://discord.com/invite/Vau8dZ3"],
    ]) {
      const link = canvas.getByRole("link", { name: new RegExp(`^${name}`) })
      await expect(link).toHaveAttribute("href", href)
      await expect(link).toHaveAttribute("target", "_blank")
      // The title alone: no description under it restates where the link goes
      await expect(link).toHaveTextContent(
        new RegExp(`^${name}\\s*\\(opens in a new tab\\)$`)
      )
    }

    // Leaves the story in the toolbar's theme
    await userEvent.click(canvas.getByRole("radio", { name: current }))
    await expect(document.documentElement).toHaveClass(current.toLowerCase())
  },
})

/** System follows the device's setting, which the description names. */
export const SystemChosen = meta.story({
  tags: ["behavior"],
  beforeEach: () => {
    localStorage.setItem(STORAGE_KEY, "system")
  },
  play: async ({ canvas }) => {
    const device = matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light"
    await expect(canvas.getByRole("radio", { name: "System" })).toBeChecked()
    await expect(
      canvas.getByText(`set to ${device} now`, { exact: false })
    ).toBeVisible()
    await expect(document.documentElement).toHaveClass(device)
  },
})

/** While the server's version loads, a placeholder stands in for it. */
export const VersionLoading = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(http.get(SERVER, never))
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Recyclarr server")).toBeVisible()
    await expect(canvas.queryByText(/^Version/)).toBeNull()
  },
})

/**
 * The server's version cannot load: it reads unknown, with no error alert. The theme still works,
 * since it needs no server.
 */
export const VersionLoadFailed = meta.story({
  tags: ["behavior"],
  beforeEach: ({ msw }) => {
    msw.use(
      http.get(SERVER, () => problem(500, { title: "Internal Server Error" }))
    )
  },
  play: async ({ canvas, globals, userEvent }) => {
    await expect(await canvas.findByText("Version unknown")).toBeVisible()
    await expect(canvas.queryByRole("alert")).toBeNull()

    const current = globals.theme === "light" ? "Light" : "Dark"
    const other = current === "Light" ? "Dark" : "Light"
    // Ends on the current choice, which leaves the story in the toolbar's theme
    for (const name of [other, current]) {
      await userEvent.click(canvas.getByRole("radio", { name }))
      await expect(document.documentElement).toHaveClass(name.toLowerCase())
    }
  },
})
