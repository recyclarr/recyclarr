import { expect, fn, screen, userEvent, within } from "storybook/test"

import { FAILURE_REASONS } from "@/lib/instance-display"
import { fromYaml, SONARR_V4, SONARR_V5, UNWANTED } from "@/lib/sample-config"
import { SERIES_SIZES } from "@/lib/sample-sizes"
import { ready, refuses } from "@/lib/story-config"
import { fill, shown } from "@/lib/story-queries"

import preview from "../../../../.storybook/preview"
import { NAME_FIELD, scoreField } from "../profile-model"
import { ProfilePage } from "../profile-page"
import {
  CUSTOMIZED_GROUPS,
  FREELEECH,
  HD_VIEW,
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

/** The header's button lists the instance's profiles, with the one on the page marked. */
export const SwitchProfile = meta.story({
  play: async () => {
    await userEvent.click(await button("Switch profile"))
    const menu = within(await shown(screen.findByRole("menu")))
    await expect(menu.getAllByRole("menuitem")).toHaveLength(4)
    await expect(
      menu.getByRole("menuitem", { name: "HD Bluray + WEB" })
    ).toHaveAttribute("aria-current", "page")
    await expect(
      menu.getByRole("menuitem", { name: "UHD Bluray + WEB" })
    ).not.toHaveAttribute("aria-current")
  },
})

/** An instance's only profile has nothing to switch to, so the button is gone. */
export const OnlyProfile = meta.story({
  args: { data: ready({ ...HD_VIEW, takenNames: [] }) },
  play: async () => {
    await expect(
      await screen.findByRole("heading", { level: 1, name: "HD Bluray + WEB" })
    ).toBeVisible()
    await expect(
      screen.queryByRole("button", { name: "Switch profile" })
    ).toBeNull()
  },
})

/** The dialog says what goes with the profile. */
export const DeleteConfirmation = meta.story({
  args: { data: changed(HD_VIEW, { scores: { scene: "-200", lq: "-600" } }) },
  play: async () => {
    await userEvent.click(await button("Delete"))
    const dialog = within(await shown(screen.findByRole("alertdialog")))
    await expect(
      dialog.getByText(
        '"HD Bluray + WEB" will be deleted from Recyclarr, with 2 custom scores. It stays in Radarr.'
      )
    ).toBeVisible()
  },
})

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
    await expect(await button("Reset qualities to default")).toBeVisible()
  },
})

/** Settings the user changed show the guide's value and a reset. */
export const SettingsChanged = meta.story({
  args: {
    part: "general",
    data: changed(HD_VIEW, { name: "Movies" }),
  },
  play: async () => {
    await expect(await field("Name")).toHaveValue("Movies")
    await expect(screen.getByText("Default: HD Bluray + WEB")).toBeVisible()
    await expect(
      screen.getByText("Guide-backed profile (HD Bluray + WEB)")
    ).toBeVisible()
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

/** The user's own scores and choices in a group. */
const CUSTOMIZED = {
  part: "formats" as const,
  data: changed(HD_VIEW, {
    scores: { "br-disk": "-500", scene: "-200", freeleech: "10" },
    groups: CUSTOMIZED_GROUPS,
  }),
}

/** Each choice in a group that differs from the guide says so; one reset undoes them all. */
export const GroupCustomized = meta.story({
  args: CUSTOMIZED,
  play: async () => {
    await expect(await checkbox("Extras")).toHaveAccessibleDescription(
      "Default: on"
    )
    await expect(await checkbox("Scene")).toHaveAccessibleDescription(
      "Default: off"
    )
    // One off by default shows that and its default score
    const scene = within(screen.getByRole("row", { name: /Scene/ }))
    await expect(scene.getByText("Default: off")).toBeVisible()
    await expect(scene.getByRole("cell", { name: "-10000" })).toBeVisible()
    await expect(
      await button(`Reset ${UNWANTED.name} to default`)
    ).toBeVisible()
  },
})

/** Removing a group asks first when the user's own scores or choices go with it. */
export const GroupRemoveConfirm = meta.story({
  args: CUSTOMIZED,
  play: async () => {
    await userEvent.click(await button(`Remove ${UNWANTED.name}`))
    const dialog = await shown(screen.findByRole("alertdialog"))
    await expect(dialog).toHaveTextContent(
      `"${UNWANTED.name}" will be removed from this profile, with 2 custom scores and your choices in it.`
    )
  },
})

/** The panel that adds groups to this profile, with what the instance already has first. */
export const AddGroups = meta.story({
  args: { part: "formats" },
  play: async () => {
    await userEvent.click(await button("Add groups"))
    const panel = within(await shown(screen.findByRole("dialog")))
    await expect(
      panel.getByRole("checkbox", { name: UNWANTED.name })
    ).toHaveAttribute("aria-readonly", "true")
    await expect(
      within(
        panel.getByRole("list", { name: "More from the guide" })
      ).getAllByRole("listitem")[0]
    ).toHaveTextContent("Suggested by guide")
  },
})

/** Neither the profile, its guide profile, nor the instance sets any sizes. */
export const SizesNotManaged = meta.story({
  args: { part: "sizes", data: ready({ ...HD_VIEW, sizes: undefined }) },
  play: async () => {
    await expect(await screen.findByLabelText("Sizes")).toHaveValue(
      "Not managed"
    )
    await expect(screen.queryByRole("table")).toBeNull()
  },
})

/** Sonarr v4 has one set of sizes for all profiles, so the ones in this profile have no effect. */
export const SizesNotUsed = meta.story({
  args: {
    instance: fromYaml(SONARR_V4),
    part: "sizes",
    data: ready({
      ...WEB_VIEW,
      sizes: {
        state: "known",
        source: "default",
        inUse: SERIES_SIZES,
        skipReason: "qualityProfileQualityDefinitionIgnored",
      },
    }),
  },
  play: async () => {
    await expect(await screen.findByText("Needs Sonarr v5")).toBeVisible()
  },
})

const CANNOT_CONNECT = {
  state: "unknown",
  reason: FAILURE_REASONS.serviceUnavailable,
  onRetry: fn(),
} as const

/** Which sizes apply depends on Sonarr's version, which only Sonarr tells. */
export const SizesCannotConnect = meta.story({
  args: {
    instance: { ...SONARR_V5, version: undefined },
    part: "sizes",
    data: ready({ ...WEB_VIEW, sizes: CANNOT_CONNECT }),
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot connect"
    )
    await userEvent.click(await button("Try again"))
    await expect(CANNOT_CONNECT.onRetry).toHaveBeenCalled()
  },
})

export const SizesTryingAgain = meta.story({
  args: {
    instance: { ...SONARR_V5, version: undefined },
    part: "sizes",
    data: ready({ ...WEB_VIEW, sizes: { ...CANNOT_CONNECT, retrying: true } }),
  },
  play: async () => {
    await expect(await button("Try again")).toBeDisabled()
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
