import { expect, screen, within } from "storybook/test"

import { fromYaml, RADARR, SONARR_V5, UNWANTED } from "@/lib/sample-config"
import { ANIME_SIZES_CHANGED } from "@/lib/sample-sizes"
import { ready } from "@/lib/story-config"

import preview from "../../../../.storybook/preview"
import { ProfilePage } from "../profile-page"
import { CUSTOMIZED_GROUPS, HD_VIEW, WEB_VIEW } from "../sample-profiles"
import { changed, PROFILE_PAGE } from "./story-setup"

// General and Upgrades are left out: like Custom Formats, they show the same fields locked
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

/** The same tables as for editing, locked: no reset, no buttons, and the guide's value stays. */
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
    await expect(group.getByRole("checkbox", { name: "Scene" })).toBeChecked()
    await expect(
      group.getByRole("checkbox", { name: "Extras" })
    ).not.toBeChecked()
    for (const checkbox of screen.getAllByRole("checkbox")) {
      await expect(checkbox).toHaveAttribute("aria-readonly", "true")
    }
    for (const field of screen.getAllByRole("textbox")) {
      await expect(field).toHaveAttribute("readonly")
    }
    for (const name of [/^Remove/, /^Reset/, /^Add/, "Save", "Delete"]) {
      await expect(screen.queryByRole("button", { name })).toBeNull()
    }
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
    await expect(await screen.findByText("Set by this profile.")).toBeVisible()
    await expect(screen.getByText("Default: 5")).toBeVisible()
  },
})
