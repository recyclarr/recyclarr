// What the stories of the configuration pages share: the app frame around the page, and the ways
// a save can end

import type { ComponentType } from "react"

import { AppFrame } from "@/components/app-frame"
import type { ConfigData, ConfigInstance } from "@/components/config-page"
import type { SaveProblem } from "@/hooks/use-config-form"
import {
  HOME,
  instanceHref,
  navWithInstance,
  type InstancePagePath,
} from "@/navigation"

import { withStoryRouter } from "./story-router"

/**
 * Story decorators that show an instance's own page, or one of its configuration pages, as the
 * app does. `below` is the address part of a page that the sidebar does not list, such as one
 * profile's page; it gets a link back to the listed page titled `backTo`.
 */
export const inApp = (
  page?: InstancePagePath,
  below?: { path: string; backTo: string }
) => [
  (
    Story: ComponentType,
    {
      args,
    }: { args: { instance?: Pick<ConfigInstance, "name">; name?: string } }
  ) => {
    const instance = args.instance?.name ?? args.name ?? "radarr-4k"
    const href = instanceHref(instance, page)
    return (
      <AppFrame
        nav={navWithInstance(instance)}
        home={HOME}
        currentHref={below ? `${href}/${below.path}` : href}
        back={below && { title: below.backTo, href, onBack: () => {} }}
      >
        <Story />
      </AppFrame>
    )
  },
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

export const saves = (): Promise<SaveProblem[]> => Promise.resolve([])

/** A save that never ends. */
export const savesForever = () => new Promise<SaveProblem[]>(() => {})

export const refuses =
  (...problems: SaveProblem[]) =>
  () =>
    Promise.resolve(problems)
