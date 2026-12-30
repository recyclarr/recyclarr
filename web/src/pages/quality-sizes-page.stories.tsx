import { expect, screen } from "storybook/test"

import { fromYaml, RADARR, readOnly } from "@/lib/sample-config"
import {
  MOVIE_SIZES,
  MOVIE_SIZES_CHANGED,
  UNKNOWN_SIZES,
} from "@/lib/sample-sizes"
import { inApp, PAGE_PARAMETERS, ready } from "@/lib/story-config"

import preview from "../../.storybook/preview"
import { QualitySizesPage } from "./quality-sizes-page"

const meta = preview.meta({
  component: QualitySizesPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("quality-sizes"),
  args: {
    instance: fromYaml(RADARR),
    data: ready({ byDefault: MOVIE_SIZES }),
  },
})

export const Default = meta.story({
  play: async () => {
    await expect(await screen.findByDisplayValue("movie")).toBeVisible()
    await expect(
      screen.getByRole("cell", { name: "Bluray-1080p" })
    ).toBeVisible()
  },
})

/** The file changes some values: the name stays, and each changed one shows the guide's too. */
export const Changed = meta.story({
  args: { data: ready({ byDefault: MOVIE_SIZES_CHANGED }) },
  play: async () => {
    await expect(await screen.findByDisplayValue("movie")).toBeVisible()
    await expect(screen.getByText("Default: 12.5")).toBeVisible()
  },
})

/** The file names sizes that the guide does not have. */
export const NotInGuide = meta.story({
  args: { data: ready({ byDefault: UNKNOWN_SIZES }) },
  play: async () => {
    await expect(await screen.findByText("Not in the guide")).toBeVisible()
    await expect(screen.queryByRole("table")).toBeNull()
  },
})

/** An instance from the web UI, whose configuration cannot be edited yet, with nothing set. */
export const NothingConfigured = meta.story({
  args: { instance: readOnly(RADARR), data: ready({}) },
  play: async () => {
    await expect(await screen.findByDisplayValue("Not managed")).toBeVisible()
  },
})
