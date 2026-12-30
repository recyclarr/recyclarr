import { expect, fn, screen, userEvent, within } from "storybook/test"

import {
  ANIME,
  fromYaml,
  HD,
  OWN,
  RADARR,
  readOnly,
  UHD,
} from "@/lib/sample-config"
import { inApp, PAGE_PARAMETERS, ready } from "@/lib/story-config"
import { shown } from "@/lib/story-queries"

import preview from "../../../.storybook/preview"
import {
  QualityProfilesPage,
  type ProfileRow,
  type QualityProfilesView,
} from "./quality-profiles-page"

const row = (
  { id, name }: { id: string; name: string },
  rest: Partial<ProfileRow>
): ProfileRow => ({
  id,
  name,
  href: `/instances/radarr-4k/quality-profiles/${id}`,
  fromGuide: true,
  customFormats: 0,
  customScores: 0,
  ...rest,
})

const VIEW: QualityProfilesView = {
  profiles: [
    row(HD, { customFormats: 33, customScores: 2 }),
    row(UHD, { customFormats: 46 }),
    row(ANIME, { customFormats: 12 }),
    row(OWN, { customFormats: 13, fromGuide: false }),
  ],
  guide: [
    { ...HD, category: "Standard", inInstance: true },
    { ...UHD, category: "Standard", inInstance: true },
    { id: "remux-web", name: "Remux + WEB 1080p", category: "Standard" },
    { id: "remux-uhd", name: "Remux + WEB 2160p", category: "Standard" },
    { ...ANIME, category: "Anime", inInstance: true },
  ],
}

const EMPTY: QualityProfilesView = {
  profiles: [],
  guide: VIEW.guide.map((p) => ({ ...p, inInstance: false })),
}

const meta = preview.meta({
  component: QualityProfilesPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("quality-profiles"),
  args: {
    instance: RADARR,
    data: ready(VIEW),
    onAdd: fn(async () => {}),
    onCreate: fn(),
    onDelete: fn(async () => {}),
  },
})

const panel = async () => within(await shown(screen.findByRole("dialog")))

async function openDelete() {
  await userEvent.click(
    await screen.findByRole("button", { name: `Delete ${HD.name}` })
  )
  return within(await shown(screen.findByRole("alertdialog")))
}

/** Each row leads to the profile's own page. */
export const Default = meta.story({
  play: async () => {
    const link = await screen.findByRole("link", { name: /^HD Bluray/ })
    await expect(link).toHaveTextContent("Guide-backed·33 custom formats")
    await expect(link).toHaveAttribute(
      "href",
      "/instances/radarr-4k/quality-profiles/hd"
    )
  },
})

/** A guide profile the instance already has says so and can be picked again. */
export const Adding = meta.story({
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Add profiles" })
    )
    const picker = await panel()
    await expect(picker.getAllByText("Already added")).toHaveLength(3)
    await userEvent.click(picker.getByRole("checkbox", { name: HD.name }))
    await expect(picker.getByRole("status")).toHaveTextContent("1 selected")
  },
})

/** Adding takes effect at once, since the page has no Save. */
export const Added = meta.story({
  tags: ["behavior"],
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Add profiles" })
    )
    const picker = await panel()
    await userEvent.click(picker.getByRole("checkbox", { name: HD.name }))
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Remux + WEB 1080p" })
    )
    await userEvent.click(picker.getByRole("button", { name: "Add 2" }))
    await shown(screen.findByText("radarr-4k: 2 profiles added"))
    await expect(args.onAdd).toHaveBeenCalledWith(["hd", "remux-web"])
  },
})

/** The server refuses the profile: the panel stays open with the reason. */
export const AddFailed = meta.story({
  tags: ["behavior"],
  args: {
    onAdd: () => Promise.reject(new Error("The guide no longer has it.")),
  },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Add profiles" })
    )
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Remux + WEB 1080p" })
    )
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await expect(await picker.findByRole("alert")).toHaveTextContent(
      "The guide no longer has it."
    )
  },
})

/** A new instance opens the picker, which can also start a profile without the guide. */
export const Empty = meta.story({
  args: { data: ready(EMPTY) },
  play: async () => {
    const picker = await panel()
    await expect(
      picker.getByRole("button", { name: "Create user-defined profile" })
    ).toBeEnabled()
  },
})

export const OwnCreated = meta.story({
  tags: ["behavior"],
  args: { data: ready(EMPTY) },
  play: async ({ args }) => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("button", { name: "Create user-defined profile" })
    )
    await expect(args.onCreate).toHaveBeenCalled()
  },
})

/** The dialog says what goes with the profile. */
export const DeleteConfirm = meta.story({
  play: async () => {
    const dialog = await openDelete()
    await expect(
      dialog.getByText(
        '"HD Bluray + WEB" will be removed from your config, with 2 custom scores. The profile stays in Radarr.'
      )
    ).toBeVisible()
  },
})

export const Deleted = meta.story({
  tags: ["behavior"],
  play: async ({ args }) => {
    const dialog = await openDelete()
    await userEvent.click(
      dialog.getByRole("button", { name: "Delete quality profile" })
    )
    await shown(screen.findByText("HD Bluray + WEB: deleted"))
    await expect(args.onDelete).toHaveBeenCalledWith("hd")
  },
})

export const YamlInstance = meta.story({
  args: { instance: fromYaml(RADARR) },
  play: async () => {
    await expect(await screen.findByText("recyclarr.yml")).toBeVisible()
    await expect(
      screen.queryByRole("button", { name: /^(Add|Delete)/ })
    ).toBeNull()
  },
})

/** Two profiles in the file have the same name, so syncs skip the second one. */
export const Skipped = meta.story({
  args: {
    instance: fromYaml(RADARR),
    data: ready({
      ...VIEW,
      profiles: [
        ...VIEW.profiles,
        row(
          { id: "own-2", name: OWN.name },
          { fromGuide: false, skipReason: "qualityProfileDuplicateName" }
        ),
      ],
    }),
  },
  play: async () => {
    await expect(await screen.findByText("Name used twice")).toBeVisible()
  },
})

/** An instance from the web UI, whose configuration cannot be edited yet, with nothing set. */
export const ApiUnset = meta.story({
  args: { instance: readOnly(RADARR), data: ready(EMPTY) },
  play: async () => {
    await expect(
      await screen.findByText("No quality profiles yet")
    ).toBeVisible()
    await expect(screen.queryByRole("dialog")).toBeNull()
  },
})
