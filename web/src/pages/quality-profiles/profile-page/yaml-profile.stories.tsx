import { expect, screen, within } from "storybook/test"

import { NO_SIZES } from "@/lib/quality-sizes"
import { fromYaml, RADARR, SONARR_V5, UNWANTED } from "@/lib/sample-config"

import preview from "../../../../.storybook/preview"
import { ProfilePage } from "../profile-page"
import { FREELEECH, HD_VIEW, WEB_VIEW } from "../sample-profiles"
import { changed, PROFILE_PAGE } from "./story-setup"

// General and Upgrades are left out: like Custom Formats, they show each setting as plain text
const meta = preview.meta({
  component: ProfilePage,
  ...PROFILE_PAGE,
  args: { ...PROFILE_PAGE.args, instance: fromYaml(RADARR) },
})

export const Qualities = meta.story({
  args: { part: "qualities" },
  play: async () => {
    const list = await screen.findByRole("list", { name: "Qualities" })
    await expect(within(list).getByText("Bluray-1080p")).toBeVisible()
    await expect(within(list).queryByRole("checkbox")).toBeNull()
  },
})

/** Plain text. The user's own scores show like any other value. */
export const CustomFormats = meta.story({
  args: {
    part: "formats",
    data: changed(HD_VIEW, {
      scores: { freeleech: "10" },
      used: [FREELEECH.id, UNWANTED.id],
      resetOthers: true,
      resetExcept: "My format",
    }),
  },
  play: async () => {
    await expect(await screen.findByText("recyclarr.yml")).toBeVisible()
    await expect(screen.queryByRole("textbox")).toBeNull()
    await expect(screen.queryByRole("checkbox")).toBeNull()
    await expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
  },
})

export const QualitySizes = meta.story({
  args: {
    instance: fromYaml(SONARR_V5),
    part: "sizes",
    data: changed(WEB_VIEW, { sizes: { ...NO_SIZES, type: "anime" } }),
  },
  play: async () => {
    await expect(await screen.findByText("This profile")).toBeVisible()
    await expect(screen.queryByRole("combobox")).toBeNull()
  },
})
