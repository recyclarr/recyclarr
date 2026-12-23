import { expect, screen, userEvent } from "storybook/test"

import { NO_SIZES } from "@/lib/quality-sizes"
import { SONARR_V5, UNWANTED } from "@/lib/sample-config"
import { ready, refuses } from "@/lib/story-config"
import { fill } from "@/lib/story-queries"

import preview from "../../../../.storybook/preview"
import { memberKey, NAME_FIELD, scoreField } from "../profile-model"
import { ProfilePage } from "../profile-page"
import {
  FREELEECH,
  HD_VIEW,
  SIZES_PER_PROFILE,
  WEB_VIEW,
} from "../sample-profiles"
import {
  button,
  changed,
  checkbox,
  field,
  PROFILE_PAGE,
  save,
  select,
} from "./story-setup"

const meta = preview.meta({ component: ProfilePage, ...PROFILE_PAGE })

/** The user's list replaces the guide's, and one reset gives it back. */
export const QualitiesChanged = meta.story({
  args: {
    part: "qualities",
    data: changed(HD_VIEW, {
      qualities: HD_VIEW.guide?.qualities.map((q) =>
        q.id === "Remux-1080p" ? { ...q, enabled: true } : q
      ),
    }),
  },
  play: async () => {
    await expect(
      await screen.findByText("Your list. Guide updates no longer change it.")
    ).toBeVisible()
    await expect(await button("Reset to guide: qualities")).toBeVisible()
  },
})

/** Radarr lacks a quality from the guide: a warning, because the user did not cause it. */
export const QualityMissing = meta.story({
  args: {
    part: "qualities",
    data: ready({
      ...HD_VIEW,
      serviceQualities: HD_VIEW.serviceQualities?.filter(
        (q) => q !== "Bluray-720p"
      ),
    }),
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Radarr does not have these qualities from the guide: Bluray-720p."
    )
    await expect(screen.getByText("Not in Radarr")).toBeVisible()
  },
})

/** Resetting other scores can leave some out, by name or by pattern. */
export const OtherScoresReset = meta.story({
  args: {
    part: "formats",
    data: changed(HD_VIEW, { resetOthers: true, resetExcept: "My format" }),
  },
  play: async () => {
    await expect(await field("Except these names")).toHaveValue("My format")
    await expect(await field("Except these patterns (regex)")).toBeVisible()
  },
})

/** Before the save, the row of a group just turned off says what that removes. */
export const GroupTurnedOff = meta.story({
  args: {
    part: "formats",
    data: changed(HD_VIEW, {
      scores: { "br-disk": "-500", lq: "-500" },
      excluded: [memberKey(UNWANTED.id, "extras")],
    }),
  },
  play: async () => {
    const group = await checkbox(UNWANTED.name)
    await userEvent.click(group)
    await expect(group).toHaveAccessibleDescription(
      "Removes 2 custom scores and 1 exclusion"
    )
    await expect(
      screen.queryByRole("textbox", { name: "BR-DISK score" })
    ).toBeNull()
  },
})

/** Radarr and Sonarr v4 share one set of sizes, so the profile only leads to it. */
export const SizesShared = meta.story({
  args: { part: "sizes" },
  play: async () => {
    await expect(
      await screen.findByRole("link", {
        name: "Quality Sizes of this instance",
      })
    ).toHaveAttribute("href", "/instances/radarr-4k/quality-sizes")
  },
})

export const SizesCustom = meta.story({
  args: {
    instance: SONARR_V5,
    part: "sizes",
    data: changed(WEB_VIEW, {
      sizes: {
        ...NO_SIZES,
        type: "series",
        changes: { "Bluray-1080p": { min: "60" } },
      },
    }),
  },
  play: async () => {
    await expect(await select("Sizes from")).toHaveTextContent("This profile")
    await expect(await field("Bluray-1080p Min")).toHaveValue("60")
  },
})

/** After an upgrade to Sonarr v5, the profile says which sizes changed. */
export const SizesAfterUpgrade = meta.story({
  args: {
    instance: SONARR_V5,
    part: "sizes",
    data: ready({
      ...WEB_VIEW,
      sizes: {
        ...SIZES_PER_PROFILE,
        guideType: "series",
        notice:
          "Instance sizes no longer apply on Sonarr v5. This profile uses the guide's.",
      },
    }),
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Instance sizes no longer apply on Sonarr v5."
    )
  },
})

/** The server refuses the save as a whole and two settings, each in its own part. */
export const SaveFailed = meta.story({
  args: {
    onSave: refuses(
      { message: "The guide no longer has this profile." },
      { field: NAME_FIELD, message: "Already used" },
      { field: scoreField(FREELEECH.id), message: "Too high" }
    ),
  },
  play: async () => {
    await fill(await field("Name"), "Movies")
    await save()
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "The guide no longer has this profile."
    )
    await expect(await field("Name")).toHaveAccessibleDescription(
      "Already used"
    )
    await expect(await button("Custom Formats 1 error")).toBeVisible()
  },
})

/** On a phone, a dropdown moves between the parts. */
export const Phone = meta.story({
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async () => {
    await expect(await select("Profile settings")).toHaveTextContent("General")
  },
})
