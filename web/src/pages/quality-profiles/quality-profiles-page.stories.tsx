import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import {
  ANIME,
  fromYaml,
  HD,
  neverConnected,
  OWN,
  RADARR,
  UHD,
} from "@/lib/sample-config"
import {
  inApp,
  loadFailed,
  LOADING,
  notConnected,
  PAGE_PARAMETERS,
  ready,
} from "@/lib/story-config"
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
    { ...HD, category: "Standard", added: true },
    { ...UHD, category: "Standard", added: true },
    { id: "remux-web", name: "Remux + WEB 1080p", category: "Standard" },
    { id: "remux-uhd", name: "Remux + WEB 2160p", category: "Standard" },
    { ...ANIME, category: "Anime", added: true },
  ],
}

const EMPTY: QualityProfilesView = {
  profiles: [],
  guide: VIEW.guide.map((p) => ({ ...p, added: false })),
}

const meta = preview.meta({
  component: QualityProfilesPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("radarr-4k"),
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
    await expect(link).toHaveTextContent("Guide·33 custom formats")
    await expect(link).toHaveAttribute(
      "href",
      "/instances/radarr-4k/quality-profiles/hd"
    )
  },
})

/** Adding takes effect at once, since the page has no Save. */
export const Added = meta.story({
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Add profiles" })
    )
    const picker = await panel()
    await expect(picker.getByRole("checkbox", { name: HD.name })).toBeDisabled()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Remux + WEB 1080p" })
    )
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await shown(screen.findByText("radarr-4k: 1 profile added"))
    await expect(args.onAdd).toHaveBeenCalledWith(["remux-web"])
  },
})

/** The server refuses the profile: the panel stays open with the reason. */
export const AddFailed = meta.story({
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
  play: async ({ args }) => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("button", { name: "Create your own" })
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
        "Also removes 2 custom scores. The profile stays in Radarr."
      )
    ).toBeVisible()
  },
})

export const Deleted = meta.story({
  play: async ({ args }) => {
    const dialog = await openDelete()
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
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
      "Cannot load Quality Profiles"
    )
  },
})
