import { expect, screen, userEvent, waitFor, within } from "storybook/test"

import { SONARR_V5 } from "@/lib/sample-config"
import { ready, refuses } from "@/lib/story-config"
import { pickInSplit, SELECT_OPEN, shown } from "@/lib/story-queries"

import preview from "../../../../.storybook/preview"
import { EMPTY_PROFILE, NAME_FIELD, scoreField } from "../profile-model"
import { ProfilePage } from "../profile-page"
import { FREELEECH, OWN_VIEW, WEB_VIEW } from "../sample-profiles"
import {
  button,
  checkbox,
  field,
  PROFILE_PAGE,
  save,
  select,
} from "./story-setup"

const meta = preview.meta({
  component: ProfilePage,
  ...PROFILE_PAGE,
  tags: ["behavior"],
})

const openPart = (name: RegExp) => pickInSplit("Profile settings", name)

async function pick(name: string, option: string) {
  await userEvent.click(await select(name))
  await userEvent.click(await screen.findByRole("option", { name: option }))
}

async function replace(name: string, text: string) {
  const input = await field(name)
  await userEvent.clear(input)
  await userEvent.type(input, text)
}

export const NameReset = meta.story({
  play: async () => {
    await replace("Name", "Movies")
    await userEvent.click(await button("Reset to guide: name"))
    await expect(await field("Name")).toHaveValue("HD Bluray + WEB")
  },
})

/** The other upgrade settings show only while upgrades are allowed. */
export const UpgradesNotAllowed = meta.story({
  args: { part: "upgrades" },
  play: async () => {
    await field("Upgrade until score")
    await pick("Upgrades", "Not allowed")
    await expect(
      screen.queryByRole("textbox", { name: "Upgrade until score" })
    ).toBeNull()
    await userEvent.click(await button("Reset to guide: upgrades"))
    await expect(await field("Upgrade until score")).toBeVisible()
  },
})

/** Save opens the part with the error and moves to the field. */
export const NameRequired = meta.story({
  args: { data: ready({ ...OWN_VIEW, config: EMPTY_PROFILE }) },
  play: async () => {
    await openPart(/^Qualities/)
    await userEvent.click(await checkbox("Bluray-1080p"))
    await save()
    const name = await field("Name")
    await waitFor(() => expect(name).toHaveFocus())
    await expect(name).toHaveAccessibleDescription("Enter a name")
  },
})

/** The first change makes the whole list the user's; undoing it gives it back to the guide. */
export const QualitiesEdited = meta.story({
  args: { part: "qualities" },
  play: async () => {
    const remux = await checkbox("Remux-1080p")
    await userEvent.click(remux)
    await expect(
      screen.getByText("Your list. Guide updates no longer change it.")
    ).toBeVisible()
    await userEvent.click(remux)
    await expect(await button("Save")).toBeDisabled()
    await userEvent.click(remux)
    await userEvent.click(await button("Reset to guide: qualities"))
    await expect(remux).not.toBeChecked()
  },
})

/** The qualities that neither the user nor the guide placed can come first. */
export const OthersFirst = meta.story({
  args: { data: ready(OWN_VIEW), part: "qualities" },
  play: async () => {
    const firstName = () =>
      within(screen.getByRole("list", { name: "Qualities" })).getAllByRole(
        "checkbox"
      )[0]?.id
    const first = await checkbox("Bluray-720p")
    await expect(firstName()).toBe(first.id)
    await userEvent.click(await checkbox("Unlisted qualities first"))
    await expect(firstName()).not.toBe(first.id)
    // Turning one on places it, and the rest still move as a whole
    await userEvent.click(await checkbox("Unknown"))
    await expect(await checkbox("Unknown")).toBeChecked()
  },
})

/** One custom format of a group is left out; a required one cannot be. */
export const MemberExcluded = meta.story({
  args: { part: "formats" },
  play: async () => {
    await userEvent.click(await checkbox("Extras"))
    await expect(
      screen.queryByRole("textbox", { name: "Extras score" })
    ).toBeNull()
    await expect(await checkbox("AMZN")).toBeDisabled()
  },
})

/** The user's own score offers a reset; emptying the field does the same. */
export const ScoreReset = meta.story({
  args: { part: "formats" },
  play: async () => {
    await replace("FreeLeech score", "10")
    await userEvent.click(await button("Reset to guide: FreeLeech score"))
    await expect(await field("FreeLeech score")).toHaveValue("1")
    await replace("FreeLeech score", "10")
    await userEvent.clear(await field("FreeLeech score"))
    await userEvent.tab()
    await expect(await field("FreeLeech score")).toHaveValue("1")
  },
})

/** Without a score set the default one applies, so picking it again leaves nothing to save. */
export const ScoreSetDefault = meta.story({
  args: { data: ready(OWN_VIEW), part: "formats" },
  play: async () => {
    await pick("Score set", "german")
    await expect(await button("Save")).toBeEnabled()
    await pick("Score set", "Default")
    await expect(await button("Save")).toBeDisabled()
  },
})

/** A guide profile that names no score set uses the default one, and can go back to it. */
export const ScoreSetReset = meta.story({
  args: { part: "formats" },
  play: async () => {
    await pick("Score set", "german")
    await userEvent.click(await button("Reset to guide: score set"))
    await expect(await select("Score set")).toHaveTextContent("Default")
    await expect(await button("Save")).toBeDisabled()
  },
})

/** The profile's own sizes start from the ones in effect. */
export const OwnSizesStart = meta.story({
  args: { instance: SONARR_V5, data: ready(WEB_VIEW), part: "sizes" },
  play: async () => {
    await pick("Sizes from", "This profile")
    await expect(await field("Bluray-1080p Min")).toHaveValue("50.4")
    await replace("Bluray-1080p Min", "60")
    await expect(await button("Save")).toBeEnabled()
  },
})

/** Turning off a quality breaks a setting in another part: Save opens that part. */
export const ErrorInAnotherPart = meta.story({
  args: { part: "qualities" },
  play: async () => {
    await userEvent.click(await checkbox("Bluray-1080p"))
    await save()
    const until = await select("Upgrade until quality")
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

const refusesTwo = refuses(
  { field: NAME_FIELD, message: "Already used" },
  { field: scoreField(FREELEECH.id), message: "Too high" }
)

/** Errors in several parts: Save opens the first, and each part shows its own. */
export const ErrorsInTwoParts = meta.story({
  args: { part: "upgrades", onSave: refusesTwo },
  play: async () => {
    await replace("Upgrade until score", "5000")
    await save()
    await expect(await field("Name")).toHaveAccessibleDescription(
      "Already used"
    )
    await openPart(/^Custom Formats 1 error/)
    await expect(await field("FreeLeech score")).toHaveAccessibleDescription(
      "Too high"
    )
  },
})

/** On a phone, the dropdown marks the parts with errors. */
export const PhoneErrors = meta.story({
  args: { onSave: refusesTwo },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  parameters: SELECT_OPEN,
  play: async () => {
    await replace("Name", "Movies")
    await save()
    const parts = await select("Profile settings")
    await expect(
      await within(parts).findByRole("img", { name: "1 error" })
    ).toBeVisible()
    await userEvent.click(parts)
    await shown(screen.findByRole("option", { name: "Custom Formats 1 error" }))
  },
})
