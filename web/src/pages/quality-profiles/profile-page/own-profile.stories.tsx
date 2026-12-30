import { expect, screen } from "storybook/test"

import { SONARR_V5 } from "@/lib/sample-config"
import { ready } from "@/lib/story-config"

import preview from "../../../../.storybook/preview"
import { EMPTY_PROFILE } from "../profile-model"
import { ProfilePage } from "../profile-page"
import { OWN_SONARR_VIEW, OWN_VIEW } from "../sample-profiles"
import { button, checkbox, field, PROFILE_PAGE, select } from "./story-setup"

const meta = preview.meta({
  component: ProfilePage,
  ...PROFILE_PAGE,
  args: { ...PROFILE_PAGE.args, data: ready(OWN_VIEW) },
})

/** A new profile has no name yet, and Recyclarr leaves the language alone. */
export const General = meta.story({
  args: {
    data: ready({ ...OWN_VIEW, config: EMPTY_PROFILE }),
    onDelete: undefined,
  },
  play: async () => {
    await expect(
      await screen.findByRole("heading", { level: 1, name: "New profile" })
    ).toBeVisible()
    await expect(screen.getByText("User-defined profile")).toBeVisible()
    await expect(await field("Name")).toHaveValue("")
    await expect(await select("Language")).toHaveTextContent("Not managed")
  },
})

/** The user's own list, with a choice of where the unlisted qualities go. */
export const Qualities = meta.story({
  args: { part: "qualities" },
  play: async () => {
    await expect(await checkbox("Unlisted qualities first")).not.toBeChecked()
  },
})

/** Without the guide, a setting the user leaves out is not managed. */
export const Upgrades = meta.story({
  args: { part: "upgrades" },
  play: async () => {
    await expect(await field("Upgrade until score")).toHaveAttribute(
      "placeholder",
      "Not managed"
    )
    await expect(screen.queryByRole("button", { name: /^Reset/ })).toBeNull()
  },
})

/** Nothing added yet: both Add buttons, and no section for a guide profile. */
export const CustomFormats = meta.story({
  args: { part: "formats" },
  play: async () => {
    await expect(await button("Add custom formats")).toBeVisible()
    await expect(await button("Add groups")).toBeVisible()
    await expect(screen.queryByText("From the guide-backed profile")).toBeNull()
  },
})

/** Without sizes of its own or from a guide profile, it uses the instance's default. */
export const QualitySizes = meta.story({
  args: { instance: SONARR_V5, data: ready(OWN_SONARR_VIEW), part: "sizes" },
  play: async () => {
    await expect(await screen.findByText("Instance default.")).toBeVisible()
    await expect(
      screen.getByRole("link", { name: "Quality Sizes of this instance" })
    ).toHaveAttribute("href", "/instances/radarr-4k/quality-sizes")
  },
})
