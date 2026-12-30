import { expect, screen } from "storybook/test"

import { SONARR_V5 } from "@/lib/sample-config"
import { ready } from "@/lib/story-config"

import preview from "../../../../.storybook/preview"
import { ProfilePage } from "../profile-page"
import { WEB_VIEW } from "../sample-profiles"
import { checkbox, field, PROFILE_PAGE, select } from "./story-setup"

const meta = preview.meta({ component: ProfilePage, ...PROFILE_PAGE })

export const General = meta.story({
  play: async () => {
    await expect(await field("Name")).toHaveValue("HD Bluray + WEB")
    await expect(await select("Language")).toHaveTextContent("Original")
  },
})

/** The guide's quality list, then the qualities only Radarr has, turned off. */
export const Qualities = meta.story({
  args: { part: "qualities" },
  play: async () => {
    await expect(await checkbox("Bluray-1080p")).toBeChecked()
    await expect(await checkbox("WORKPRINT")).not.toBeChecked()
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  },
})

export const Upgrades = meta.story({
  args: { part: "upgrades" },
  play: async () => {
    await expect(await field("Upgrade until score")).toHaveValue("10000")
  },
})

/** Every custom format under the way it gets into the profile, with its score. */
export const CustomFormats = meta.story({
  args: { part: "formats" },
  play: async () => {
    await expect(await field("BR-DISK score")).toHaveValue("-10000")
    await expect(await field("WEB Tier 01 score")).toHaveValue("1700")
    await expect(await field("AMZN score")).toHaveValue("")
  },
})

/** On Sonarr v5, a guide profile brings its own sizes. */
export const QualitySizes = meta.story({
  args: { instance: SONARR_V5, data: ready(WEB_VIEW), part: "sizes" },
  play: async () => {
    await expect(
      await screen.findByText("Set by the guide profile.")
    ).toBeVisible()
    await expect(
      screen.getByRole("cell", { name: "Bluray-1080p" })
    ).toBeVisible()
  },
})
