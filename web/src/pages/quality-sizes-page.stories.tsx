import { expect, screen, userEvent, waitFor } from "storybook/test"

import { NO_SIZES, sizeField } from "@/lib/quality-sizes"
import { fromYaml, RADARR, SONARR_V5 } from "@/lib/sample-config"
import {
  RADARR_LIMIT,
  RADARR_SIZES,
  SONARR_LIMIT,
  SONARR_SIZES,
} from "@/lib/sample-sizes"
import {
  inApp,
  PAGE_PARAMETERS,
  ready,
  refuses,
  saves,
} from "@/lib/story-config"
import { shown } from "@/lib/story-queries"

import preview from "../../.storybook/preview"
import { QualitySizesPage, type QualitySizesView } from "./quality-sizes-page"

const VIEW: QualitySizesView = {
  config: { ...NO_SIZES, type: "movie" },
  types: RADARR_SIZES,
  preferredLimit: RADARR_LIMIT,
}

const CHANGED: QualitySizesView = {
  ...VIEW,
  config: {
    type: "movie",
    ratio: "",
    changes: {
      "WEBDL-1080p": { min: "20" },
      "Bluray-1080p": { preferred: "400", max: "500" },
    },
  },
}

const meta = preview.meta({
  component: QualitySizesPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("radarr-4k"),
  args: { instance: RADARR, data: ready(VIEW), onSave: saves },
})

const size = (name: string) => screen.findByRole("textbox", { name })
const saveButton = () => screen.getByRole("button", { name: "Save" })

async function change(name: string, text: string) {
  const field = await size(name)
  await userEvent.clear(field)
  await userEvent.type(field, text)
}

export const Default = meta.story({
  play: async () => {
    await expect(await size("Bluray-1080p Min")).toHaveValue("50.8")
    await expect(saveButton()).toBeDisabled()
    await change("Bluray-1080p Min", "60")
    await userEvent.click(saveButton())
    await shown(screen.findByText("radarr-4k: Quality Sizes saved"))
  },
})

/** Changed sizes have a border and a reset; one reset returns them all to the guide. */
export const Changed = meta.story({
  tags: ["behavior"],
  args: { data: ready(CHANGED) },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Reset to guide: WEBDL-1080p" })
    )
    await expect(await size("WEBDL-1080p Min")).toHaveValue("12.5")
    await expect(
      screen.getByRole("button", { name: "Reset to guide: all sizes" })
    ).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    await expect(await size("WEBDL-1080p Min")).toHaveValue("20")
  },
})

/** On Sonarr v5, the page says which profiles its sizes reach. */
export const SomeProfiles = meta.story({
  tags: ["behavior"],
  args: {
    instance: SONARR_V5,
    data: ready({
      config: { ...NO_SIZES, type: "series" },
      types: SONARR_SIZES,
      preferredLimit: SONARR_LIMIT,
      scope: "Used by profiles without their own sizes.",
    }),
  },
  play: async () => {
    await expect(
      await screen.findByText("Used by profiles without their own sizes.")
    ).toBeVisible()
  },
})

/** Save stores nothing while a size is wrong, and moves to the first error. */
export const InvalidSizes = meta.story({
  tags: ["behavior"],
  play: async () => {
    await change("HDTV-720p Min", "2500")
    await change("Bluray-1080p Max", "lots")
    await userEvent.click(saveButton())
    const first = await size("HDTV-720p Min")
    await waitFor(() => expect(first).toHaveFocus())
    await expect(first).toHaveAccessibleDescription(
      "Lower the minimum to the preferred size or less"
    )
    await expect(await size("Bluray-1080p Max")).toHaveAccessibleDescription(
      "Enter a number"
    )
  },
})

/** The server refuses one size and the save as a whole. */
export const SaveFailed = meta.story({
  args: {
    onSave: refuses(
      { message: "The guide no longer has the type `movie`. Pick another." },
      {
        field: sizeField("Bluray-1080p", "min"),
        message: "Radarr takes at most 2000",
      }
    ),
  },
  play: async () => {
    await change("Bluray-1080p Min", "60")
    await userEvent.click(saveButton())
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Not saved"
    )
    await expect(await size("Bluray-1080p Min")).toHaveAccessibleDescription(
      "Radarr takes at most 2000"
    )
  },
})

export const YamlInstance = meta.story({
  args: { instance: fromYaml(RADARR), data: ready(CHANGED) },
  play: async () => {
    await expect(await screen.findByText("recyclarr.yml")).toBeVisible()
    await expect(screen.queryByRole("textbox")).toBeNull()
    await expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
  },
})
