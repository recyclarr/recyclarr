// What the stories of the configuration pages share: the app frame around the page, and the ways
// a save can end

import type { ComponentType } from "react"
import { fn } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import type { ConfigData } from "@/components/config-page"
import type { SaveProblem } from "@/hooks/use-config-form"
import { HOME, NAV } from "@/navigation"

import { withStoryRouter } from "./story-router"

/** Story decorators that show a page as the app does, opened from the page titled `from`. */
export const inApp = (from: string) => [
  (Story: ComponentType) => (
    <AppFrame
      nav={NAV}
      home={HOME}
      currentHref="/instances/radarr-4k"
      back={{ title: from, href: "/instances", onBack: () => {} }}
    >
      <Story />
    </AppFrame>
  ),
  withStoryRouter,
]

/** Panels and dialogs cover the page, so each story gets its own frame. */
export const PAGE_PARAMETERS = {
  layout: "fullscreen",
  docs: { story: { inline: false, height: "720px" } },
} as const

export const ready = <T,>(value: T): ConfigData<T> => ({
  state: "ready",
  value,
})

export const LOADING: ConfigData<never> = { state: "loading" }

export const loadFailed = (): ConfigData<never> => ({
  state: "failed",
  reason:
    "Cannot reach the Recyclarr server. Check that it runs, then try again.",
  onRetry: fn(),
})

export const notConnected = (): ConfigData<never> => ({
  state: "neverConnected",
  reason: "The server could not be reached.",
  onRetry: fn(),
})

export const saves = (): Promise<SaveProblem[]> => Promise.resolve([])

/** A save that never ends. */
export const savesForever = () => new Promise<SaveProblem[]>(() => {})

export const refuses =
  (...problems: SaveProblem[]) =>
  () =>
    Promise.resolve(problems)
