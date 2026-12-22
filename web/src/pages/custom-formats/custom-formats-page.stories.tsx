import { expect, fn, userEvent, waitFor, within } from "storybook/test"

import {
  ANIME,
  AUDIO,
  fromYaml,
  GUIDE_FORMATS,
  GUIDE_GROUPS,
  HD,
  neverConnected,
  OWN,
  PROFILE_SCORES,
  PROFILES,
  RADARR,
  STREAMING,
  UHD,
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
import { body, shown, type PlayContext } from "@/lib/story-queries"

import preview from "../../../.storybook/preview"
import { CustomFormatsPage } from "./custom-formats-page"
import {
  addedGroup,
  formatField,
  groupField,
  type CustomFormatsView,
} from "./custom-formats-model"

const VIEW: CustomFormatsView = {
  config: {
    formats: [
      { id: "freeleech", profiles: PROFILES.map((p) => p.id) },
      { id: "x265-hd-", profiles: [HD.id] },
    ],
    groups: [
      addedGroup(UNWANTED, [HD.id, UHD.id, OWN.id]),
      addedGroup(STREAMING, [HD.id, UHD.id]),
      addedGroup(AUDIO, [UHD.id]),
    ],
    deleteOld: false,
  },
  profiles: PROFILES,
  guide: { customFormats: GUIDE_FORMATS, groups: GUIDE_GROUPS },
  byProfile: [HD, UHD, ANIME].map((profile) => ({
    profile,
    customFormats: Object.keys(PROFILE_SCORES[profile.id]),
  })),
  customizations: [
    { itemId: UNWANTED.id, profileId: HD.id, scores: 2, exclusions: 1 },
    { itemId: "x265-hd-", profileId: HD.id, scores: 1, exclusions: 0 },
  ],
}

const meta = preview.meta({
  component: CustomFormatsPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("radarr-4k"),
  args: { instance: RADARR, data: ready(VIEW), onSave: saves },
})

const page = ({ canvasElement }: PlayContext) => body(canvasElement)

async function openRow(context: PlayContext, name: RegExp) {
  await userEvent.click(await page(context).findByRole("button", { name }))
  return within(await shown(page(context).findByRole("dialog")))
}

/** Waits until the panel is gone; it hides the rest of the page while it slides out. */
async function closed(context: PlayContext) {
  await waitFor(() => expect(page(context).queryByRole("dialog")).toBeNull())
}

async function turnOffDefaultGroup(context: PlayContext) {
  const panel = await openRow(context, /Audio Formats/)
  await userEvent.click(panel.getByRole("button", { name: "Turn off" }))
  await closed(context)
}

const saveButton = (context: PlayContext) =>
  page(context).getByRole("button", { name: "Save" })

/** One section for each way a custom format gets into the instance. */
export const Default = meta.story({
  play: async (context) => {
    const groups = await page(context).findByRole("list", { name: "By group" })
    await expect(
      within(groups).getByRole("button", { name: /Unwanted Formats/ })
    ).toHaveTextContent("On by default·12 of 16 included·3 profiles")
    await expect(
      page(context).getByRole("button", { name: /^FreeLeech/ })
    ).toHaveTextContent("4 profiles")
    await expect(saveButton(context)).toBeDisabled()

    const panel = await openRow(context, /Anime\] Remux-1080p/)
    await expect(panel.getByText("Anime BD Tier 01")).toBeVisible()
    await userEvent.click(panel.getByRole("button", { name: "Close" }))
    await closed(context)
  },
})

/** A new instance: nothing yet, and both ways to add. */
export const Empty = meta.story({
  args: {
    data: ready({
      ...VIEW,
      config: { formats: [], groups: [], deleteOld: false },
      profiles: [],
      byProfile: [],
      customizations: [],
    }),
  },
  play: async (context) => {
    await expect(
      await page(context).findByText("No custom formats yet")
    ).toBeVisible()
    await expect(
      page(context).getByRole("button", { name: "Add groups" })
    ).toBeEnabled()
  },
})

/** A custom format that no profile uses is allowed. */
export const Unused = meta.story({
  play: async (context) => {
    const panel = await openRow(context, /^FreeLeech/)
    for (const { name } of PROFILES) {
      await userEvent.click(panel.getByRole("checkbox", { name }))
    }
    await userEvent.click(panel.getByRole("button", { name: "Done" }))
    await closed(context)
    const row = page(context).getByRole("button", { name: /^FreeLeech/ })
    await expect(row).toHaveTextContent("Unused")
    await expect(row).toHaveFocus()
  },
})

/** Custom formats picked in the panel join the list; the page's Save stores them. */
export const Added = meta.story({
  args: { onSave: fn(saves) },
  play: async (context) => {
    await userEvent.click(
      await page(context).findByRole("button", { name: "Add custom formats" })
    )
    const picker = within(await shown(page(context).findByRole("dialog")))
    await userEvent.click(picker.getByRole("checkbox", { name: "IMAX" }))
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await closed(context)
    await expect(
      page(context).getByRole("button", { name: /^IMAX/ })
    ).toBeVisible()
    await userEvent.click(saveButton(context))
    await shown(page(context).findByText("radarr-4k: Custom Formats saved"))
    await expect(saveButton(context)).toBeDisabled()
  },
})

/** A group the guide turns on by default stays listed when it is off. */
export const DefaultGroupTurnedOff = meta.story({
  play: async (context) => {
    await turnOffDefaultGroup(context)
    await expect(
      page(context).getByRole("button", { name: /Audio Formats/ })
    ).toHaveTextContent("Off")
  },
})

/** Custom formats that a group requires cannot be left out. */
export const RequiredMembers = meta.story({
  play: async (context) => {
    const panel = await openRow(context, /Audio Formats/)
    await expect(
      panel.getByRole("checkbox", { name: "TrueHD ATMOS" })
    ).toBeDisabled()
    await expect(panel.getByRole("checkbox", { name: "MP3" })).toBeEnabled()
  },
})

/** Unchecking a profile says what that removes from it. */
export const UncheckRemovesScores = meta.story({
  play: async (context) => {
    const panel = await openRow(context, /Unwanted Formats/)
    const hd = panel.getByRole("checkbox", { name: HD.name })
    await userEvent.click(hd)
    await expect(hd).toHaveAccessibleDescription(
      "Removes 2 custom scores and 1 exclusion"
    )
  },
})

/** Leaving with unsaved changes asks first; Cancel in the question keeps them. */
export const UnsavedChanges = meta.story({
  play: async (context) => {
    await turnOffDefaultGroup(context)
    await expect(saveButton(context)).toBeEnabled()
    // Phones keep the sidebar in a menu, so the page's logo leads away at every width
    await userEvent.click(
      page(context).getAllByRole("link", { name: "Recyclarr" })[0]
    )
    const dialog = within(await shown(page(context).findByRole("alertdialog")))
    await expect(dialog.getByText("Discard changes?")).toBeVisible()
  },
})

export const Saving = meta.story({
  args: { onSave: savesForever },
  play: async (context) => {
    await turnOffDefaultGroup(context)
    await userEvent.click(saveButton(context))
    await expect(
      await page(context).findByRole("button", { name: "Saving" })
    ).toBeDisabled()
  },
})

/**
 * A row marks the setting that failed, and its panel says why. A problem that another page
 * fixes shows at the top with a link there.
 */
export const SaveFailed = meta.story({
  args: {
    onSave: refuses(
      {
        message: "This instance no longer exists.",
        link: { label: "Go to Instances", to: "/instances" },
      },
      {
        field: groupField(UNWANTED.id),
        message: "Scene is no longer in this group. Turn it off.",
      },
      {
        field: formatField("freeleech"),
        message: "The guide no longer has this custom format. Remove it.",
      }
    ),
  },
  play: async (context) => {
    await turnOffDefaultGroup(context)
    await userEvent.click(saveButton(context))
    const alert = await page(context).findByRole("alert")
    await expect(alert).toHaveTextContent("Not saved")
    await expect(alert.parentElement).toHaveFocus()
    const row = page(context).getByRole("button", { name: /Unwanted Formats/ })
    await expect(
      within(row).getByRole("img", { name: "1 error" })
    ).toBeVisible()
    const panel = await openRow(context, /Unwanted Formats/)
    await expect(panel.getByText(/Scene is no longer/)).toBeVisible()
    await userEvent.click(panel.getByRole("button", { name: "Cancel" }))
    await closed(context)
  },
})

/** Text only: the file decides everything. */
export const YamlInstance = meta.story({
  args: { instance: fromYaml(RADARR) },
  play: async (context) => {
    await expect(await page(context).findByText("recyclarr.yml")).toBeVisible()
    await expect(
      page(context).queryByRole("button", { name: "Save" })
    ).toBeNull()
    const panel = await openRow(context, /Unwanted Formats/)
    await expect(panel.queryByRole("checkbox")).toBeNull()
    await expect(panel.queryByRole("button", { name: "Done" })).toBeNull()
  },
})

export const NeverConnected = meta.story({
  args: { instance: neverConnected(RADARR), data: notConnected() },
  play: async (context) => {
    await expect(await page(context).findByRole("alert")).toHaveTextContent(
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
  play: async (context) => {
    await expect(await page(context).findByRole("alert")).toHaveTextContent(
      "Cannot load Custom Formats"
    )
  },
})
