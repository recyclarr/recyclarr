import { useState } from "react"
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import { NO_SIZES } from "@/lib/quality-sizes"
import {
  fromYaml,
  neverConnected,
  RADARR,
  SONARR_V5,
  UNWANTED,
} from "@/lib/sample-config"
import {
  inApp,
  loadFailed,
  LOADING,
  notConnected,
  PAGE_PARAMETERS,
  ready,
  refuses,
  saves,
  savesForever,
} from "@/lib/story-config"
import { pickInSplit, SELECT_OPEN, shown } from "@/lib/story-queries"

import preview from "../../../.storybook/preview"
import {
  EMPTY_PROFILE,
  memberKey,
  NAME_FIELD,
  scoreField,
  type ProfileConfig,
  type ProfileView,
} from "./profile-model"
import { ProfilePage } from "./profile-page"
import {
  FREELEECH,
  HD_VIEW,
  OWN_SONARR_VIEW,
  OWN_VIEW,
  SIZES_PER_PROFILE,
  WEB_VIEW,
} from "./sample-profiles"

const changed = (view: ProfileView, config: Partial<ProfileConfig>) =>
  ready({ ...view, config: { ...view.config, ...config } })

const meta = preview.meta({
  component: ProfilePage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("Quality Profiles"),
  args: {
    instance: RADARR,
    data: ready(HD_VIEW),
    part: "qualities",
    onPartChange: fn(),
    links: {
      customFormats: "/instances/radarr-4k/custom-formats",
      qualitySizes: "/instances/radarr-4k/quality-sizes",
    },
    onSave: saves,
  },
  // The app keeps the open part in the address; here it is state
  render: function Render(args) {
    const [part, setPart] = useState(args.part)
    return <ProfilePage {...args} part={part} onPartChange={setPart} />
  },
})

const button = (name: string | RegExp) => screen.findByRole("button", { name })
const field = (name: string) => screen.findByRole("textbox", { name })
const save = async () => userEvent.click(await button("Save"))

const openPart = (name: RegExp) => pickInSplit("Profile settings", name)

async function pick(select: string, option: string) {
  await userEvent.click(await screen.findByRole("combobox", { name: select }))
  await userEvent.click(await screen.findByRole("option", { name: option }))
}

async function replace(name: string, text: string) {
  const input = await field(name)
  await userEvent.clear(input)
  await userEvent.type(input, text)
}

/** The guide's quality list, then the qualities only Radarr has, turned off. */
export const Default = meta.story({
  play: async () => {
    const list = await screen.findByRole("list", { name: "Qualities" })
    await expect(
      within(list).getByRole("checkbox", { name: "Bluray-1080p" })
    ).toBeChecked()
    await expect(
      within(list).getByRole("checkbox", { name: "WORKPRINT" })
    ).not.toBeChecked()
    await expect(await button("Save")).toBeDisabled()
  },
})

export const General = meta.story({
  args: { part: "general" },
  play: async () => {
    await replace("Name", "Movies")
    await userEvent.click(await button("Reset to guide: name"))
    await expect(await field("Name")).toHaveValue("HD Bluray + WEB")
    await expect(
      await screen.findByRole("combobox", { name: "Language" })
    ).toHaveTextContent("Original")
  },
})

export const Upgrades = meta.story({
  args: { part: "upgrades" },
  play: async () => {
    await expect(await field("Upgrade until score")).toHaveValue("10000")
    await pick("Upgrades", "Not allowed")
    await expect(
      screen.queryByRole("textbox", { name: "Upgrade until score" })
    ).toBeNull()
    await userEvent.click(await button("Reset to guide: upgrades"))
    await expect(await field("Upgrade until score")).toBeVisible()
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

/** Without the guide, a setting the user leaves out is not managed. */
export const OwnProfile = meta.story({
  args: { data: ready(OWN_VIEW), part: "upgrades" },
  play: async () => {
    const score = await field("Upgrade until score")
    await expect(score).toHaveAttribute("placeholder", "Not managed")
    await expect(
      screen.queryByRole("button", { name: /^Reset to guide/ })
    ).toBeNull()
  },
})

/** A profile the user starts from nothing needs a name. */
export const NewProfile = meta.story({
  args: {
    data: ready({ ...OWN_VIEW, config: EMPTY_PROFILE }),
    part: "general",
  },
  play: async () => {
    await expect(
      await screen.findByRole("heading", { level: 1, name: "New profile" })
    ).toBeVisible()
    await openPart(/^Qualities/)
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Bluray-1080p" })
    )
    await save()
    const name = await field("Name")
    await waitFor(() => expect(name).toHaveFocus())
    await expect(name).toHaveAccessibleDescription("Enter a name")
  },
})

/** The first change makes the whole list the user's; undoing it gives it back to the guide. */
export const QualitiesChanged = meta.story({
  play: async () => {
    const remux = await screen.findByRole("checkbox", { name: "Remux-1080p" })
    await userEvent.click(remux)
    await expect(
      screen.getByText("Your list. Guide updates no longer change it.")
    ).toBeVisible()
    await userEvent.click(remux)
    await expect(await button("Save")).toBeDisabled()
    await userEvent.click(remux)
    await userEvent.click(await button("Reset to guide: qualities"))
    await expect(remux).not.toBeChecked()
    await userEvent.click(remux)
  },
})

/** The qualities that neither the user nor the guide placed can come first. */
export const OthersFirst = meta.story({
  args: { data: ready(OWN_VIEW) },
  play: async () => {
    const names = () =>
      within(screen.getByRole("list", { name: "Qualities" }))
        .getAllByRole("checkbox")
        .map((c) => (c as HTMLElement & { id: string }).id)
    const first = await screen.findByRole("checkbox", { name: "Bluray-720p" })
    await expect(names()[0]).toBe(first.id)
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Unlisted qualities first" })
    )
    await expect(names()[0]).not.toBe(first.id)
    // Turning one on places it, and the rest still move as a whole
    await userEvent.click(screen.getByRole("checkbox", { name: "Unknown" }))
    await expect(
      screen.getByRole("checkbox", { name: "Unknown" })
    ).toBeChecked()
  },
})

/** Radarr lacks a quality from the guide: a warning, because the user did not cause it. */
export const QualityMissing = meta.story({
  args: {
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

/** A whole group stops for this profile, and the row says what that removes. */
export const GroupTurnedOff = meta.story({
  args: {
    part: "formats",
    data: changed(HD_VIEW, {
      scores: { "br-disk": "-500", lq: "-500" },
      excluded: [memberKey(UNWANTED.id, "extras")],
    }),
  },
  play: async () => {
    const group = await screen.findByRole("checkbox", { name: UNWANTED.name })
    await userEvent.click(group)
    await expect(group).toHaveAccessibleDescription(
      "Removes 2 custom scores and 1 exclusion"
    )
    await expect(
      screen.queryByRole("textbox", { name: "BR-DISK score" })
    ).toBeNull()
  },
})

/** One custom format of a group is left out; a required one cannot be. */
export const MemberExcluded = meta.story({
  args: { part: "formats" },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Extras" })
    )
    await expect(
      screen.queryByRole("textbox", { name: "Extras score" })
    ).toBeNull()
    await expect(screen.getByRole("checkbox", { name: "AMZN" })).toBeDisabled()
  },
})

/** The user's own score offers a reset; emptying the field does the same. */
export const ScoreChanged = meta.story({
  args: { part: "formats" },
  play: async () => {
    await replace("FreeLeech score", "10")
    await userEvent.click(await button("Reset to guide: FreeLeech score"))
    await expect(await field("FreeLeech score")).toHaveValue("1")
    await replace("FreeLeech score", "10")
    await userEvent.clear(await field("FreeLeech score"))
    await userEvent.tab()
    await expect(await field("FreeLeech score")).toHaveValue("1")
    await replace("FreeLeech score", "10")
  },
})

/** Resetting other scores can leave some out, by name or by pattern. */
export const ResetOtherScores = meta.story({
  args: { part: "formats" },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Reset other scores" })
    )
    await userEvent.type(await field("Except these names"), "My format")
    await expect(await field("Except these patterns (regex)")).toBeVisible()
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

/** On Sonarr v5, a guide profile brings its sizes. */
export const SizesFromGuide = meta.story({
  args: { instance: SONARR_V5, data: ready(WEB_VIEW), part: "sizes" },
  play: async () => {
    await expect(
      await screen.findByRole("combobox", { name: "Sizes from" })
    ).toHaveTextContent("The guide")
    await expect(
      screen.getByRole("cell", { name: "Bluray-1080p" })
    ).toBeVisible()
  },
})

/** The profile's own sizes start from the ones in effect. */
export const SizesCustom = meta.story({
  args: { instance: SONARR_V5, data: ready(WEB_VIEW), part: "sizes" },
  play: async () => {
    await pick("Sizes from", "This profile")
    const min = await field("Bluray-1080p Min")
    await expect(min).toHaveValue("50.4")
    await replace("Bluray-1080p Min", "60")
    await expect(await button("Save")).toBeEnabled()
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

/** A Sonarr v5 profile that is not from the guide uses the instance's sizes. */
export const SizesFromInstance = meta.story({
  args: { instance: SONARR_V5, data: ready(OWN_SONARR_VIEW), part: "sizes" },
  play: async () => {
    await expect(
      await screen.findByRole("combobox", { name: "Sizes from" })
    ).toHaveTextContent("This instance")
  },
})

/** Turning off a quality breaks a setting in another part: Save opens that part. */
export const ErrorInAnotherPart = meta.story({
  play: async () => {
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Bluray-1080p" })
    )
    await save()
    const until = await screen.findByRole("combobox", {
      name: "Upgrade until quality",
    })
    await waitFor(() => expect(until).toHaveFocus())
    await expect(until).toHaveAccessibleDescription(
      "Pick a quality that is on; Bluray-1080p is not"
    )
  },
})

/** Moving between the parts keeps what the user changed; Cancel restores all of it. */
export const UnsavedChanges = meta.story({
  args: { part: "upgrades" },
  play: async () => {
    await replace("Upgrade until score", "5000")
    await openPart(/^General/)
    await field("Name")
    await openPart(/^Upgrades/)
    await expect(await field("Upgrade until score")).toHaveValue("5000")
    await userEvent.click(await button("Cancel"))
    await expect(await field("Upgrade until score")).toHaveValue("10000")
    await replace("Upgrade until score", "5000")
  },
})

/** On a phone, a dropdown moves between the parts, and marks the ones with errors. */
export const Phone = meta.story({
  args: {
    part: "general",
    onSave: refuses(
      { field: NAME_FIELD, message: "Already used" },
      { field: scoreField(FREELEECH.id), message: "Too high" }
    ),
  },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  parameters: SELECT_OPEN,
  play: async () => {
    await replace("Name", "Movies")
    await save()
    const parts = await screen.findByRole("combobox", {
      name: "Profile settings",
    })
    await waitFor(() => expect(parts).toHaveTextContent("General"))
    await expect(
      await within(parts).findByRole("img", { name: "1 error" })
    ).toBeVisible()
    await userEvent.click(parts)
    await shown(screen.findByRole("option", { name: "Custom Formats 1 error" }))
  },
})

export const Saving = meta.story({
  args: { part: "upgrades", onSave: savesForever },
  play: async () => {
    await replace("Upgrade until score", "5000")
    await save()
    await expect(await button("Saving")).toBeDisabled()
  },
})

export const Saved = meta.story({
  args: { part: "upgrades" },
  play: async () => {
    await replace("Upgrade until score", "5000")
    await save()
    await shown(screen.findByText("radarr-4k: HD Bluray + WEB saved"))
    await expect(await button("Save")).toBeDisabled()
  },
})

/** The server refuses the save as a whole and two settings, each in its own part. */
export const SaveFailed = meta.story({
  args: {
    part: "upgrades",
    onSave: refuses(
      { message: "The guide no longer has this profile." },
      { field: NAME_FIELD, message: "Already used" },
      { field: scoreField(FREELEECH.id), message: "Too high" }
    ),
  },
  play: async () => {
    await replace("Upgrade until score", "5000")
    await save()
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "The guide no longer has this profile."
    )
    await expect(await field("Name")).toHaveAccessibleDescription(
      "Already used"
    )
    await openPart(/^Custom Formats 1 error/)
    await expect(await field("FreeLeech score")).toHaveAccessibleDescription(
      "Too high"
    )
  },
})

/** Plain text. The user's own sizes and scores show like any other value. */
export const YamlInstance = meta.story({
  args: {
    instance: fromYaml(RADARR),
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

export const YamlQualities = meta.story({
  args: { instance: fromYaml(RADARR) },
  play: async () => {
    const list = await screen.findByRole("list", { name: "Qualities" })
    await expect(within(list).getByText("Bluray-1080p")).toBeVisible()
    await expect(within(list).queryByRole("checkbox")).toBeNull()
  },
})

export const YamlSizes = meta.story({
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

export const NeverConnected = meta.story({
  args: { instance: neverConnected(RADARR), data: notConnected() },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot connect to radarr-4k"
    )
  },
})

export const Loading = meta.story({
  args: { data: LOADING },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[aria-busy=true]")).not.toBeNull()
    )
  },
})

export const LoadFailed = meta.story({
  args: { data: loadFailed() },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot load Quality profile"
    )
  },
})
