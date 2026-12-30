import { expect, screen, within } from "storybook/test"

import { fromYaml, RADARR, SONARR_V5, UNWANTED } from "@/lib/sample-config"
import { ANIME_SIZES_CHANGED } from "@/lib/sample-sizes"
import { ready } from "@/lib/story-config"

import preview from "../../../../.storybook/preview"
import { ProfilePage } from "../profile-page"
import { CUSTOMIZED_GROUPS, HD_VIEW, WEB_VIEW } from "../sample-profiles"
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

/** Plain text: a group lists what is on, and what the file turns off although the guide has it on. */
export const CustomFormats = meta.story({
  args: {
    part: "formats",
    data: changed(HD_VIEW, {
      scores: { freeleech: "10" },
      groups: CUSTOMIZED_GROUPS,
      resetOthers: true,
      resetExcept: "My format",
    }),
  },
  play: async () => {
    await expect(await screen.findByText("recyclarr.yml")).toBeVisible()
    const group = within(screen.getByRole("table", { name: UNWANTED.name }))
    await expect(group.getByText("Scene")).toBeVisible()
    await expect(group.getByText("Extras")).toBeVisible()
    await expect(group.queryByText("Retags")).toBeNull()
    await expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull()
    await expect(screen.queryByRole("textbox")).toBeNull()
    await expect(screen.queryByRole("checkbox")).toBeNull()
    await expect(screen.queryByRole("button", { name: "Save" })).toBeNull()
  },
})

/** Sizes that the file sets in the profile; a changed one shows the guide's too. */
export const QualitySizes = meta.story({
  args: {
    instance: fromYaml(SONARR_V5),
    part: "sizes",
    data: ready({
      ...WEB_VIEW,
      sizes: { state: "known", source: "profile", inUse: ANIME_SIZES_CHANGED },
    }),
  },
  play: async () => {
    await expect(await screen.findByText("This profile")).toBeVisible()
    await expect(screen.getByText("Default: 5")).toBeVisible()
  },
})
