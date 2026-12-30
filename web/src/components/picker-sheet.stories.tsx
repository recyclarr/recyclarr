import { useState } from "react"
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import { splitGuideName } from "@/lib/guide-config"
import {
  ANIME,
  ANIME_STREAMING,
  GUIDE_FORMATS,
  GUIDE_GROUPS,
  HD,
  UHD,
  UNWANTED,
} from "@/lib/sample-config"
import { fill, shown } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { PickerSheet, type PickerItem } from "./picker-sheet"
import { Button } from "./ui/button"

const FORMAT_ITEMS: PickerItem[] = GUIDE_FORMATS.map((f) => ({
  ...f,
  added: f.name === "x265 (HD)",
  note: f.name === "BR-DISK" ? "In a group" : undefined,
}))

const GROUP_ITEMS: PickerItem[] = GUIDE_GROUPS.map((g) => ({
  id: g.id,
  name: g.name,
  added: g === UNWANTED,
  inInstance: g === UNWANTED || g === ANIME_STREAMING,
  note: g.suggestedProfiles.includes(HD.id) ? "Suggested by guide" : undefined,
}))

const meta = preview.meta({
  component: PickerSheet,
  decorators: [withStoryRouter],
  parameters: { docs: { story: { inline: false, height: "720px" } } },
  args: {
    open: true,
    onOpenChange: () => {},
    noun: "custom formats",
    items: { state: "ready", items: FORMAT_ITEMS },
    onAdd: fn(),
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open)
    return (
      <>
        <Button onClick={() => setOpen(true)}>Open</Button>
        <PickerSheet {...args} open={open} onOpenChange={setOpen} />
      </>
    )
  },
})

const panel = async () => within(await shown(screen.findByRole("dialog")))

/** Items the instance already has are checked and locked. */
export const CustomFormats = meta.story({
  play: async () => {
    const picker = await panel()
    await expect(
      picker.getByRole("checkbox", { name: "x265 (HD)" })
    ).toHaveAttribute("aria-readonly", "true")
    await userEvent.click(picker.getByRole("checkbox", { name: "IMAX" }))
    await expect(picker.getByRole("status")).toHaveTextContent("1 selected")
  },
})

/** A search keeps the picks. Adding closes the panel, which opens empty the next time. */
export const Added = meta.story({
  tags: ["behavior"],
  play: async ({ args }) => {
    const picker = await panel()
    await userEvent.click(picker.getByRole("checkbox", { name: "IMAX" }))
    await userEvent.type(picker.getByRole("searchbox"), "free")
    await userEvent.click(picker.getByRole("checkbox", { name: "FreeLeech" }))
    await userEvent.clear(picker.getByRole("searchbox"))
    await expect(picker.getByRole("status")).toHaveTextContent("2 selected")

    await userEvent.click(picker.getByRole("button", { name: "Add 2" }))
    await expect(args.onAdd).toHaveBeenCalledWith(["imax", "freeleech"])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await userEvent.click(screen.getByRole("button", { name: "Open" }))
    const again = await panel()
    await expect(
      again.getByRole("checkbox", { name: "IMAX" })
    ).not.toBeChecked()
  },
})

/**
 * Groups to add to a profile: what the instance already has comes before the rest of the guide, and
 * what the profile itself has is last there.
 */
export const Groups = meta.story({
  args: {
    noun: "groups",
    instanceFirst: true,
    items: { state: "ready", items: GROUP_ITEMS },
  },
  play: async () => {
    const picker = await panel()
    const here = within(
      picker.getByRole("list", { name: "Already in this instance" })
    )
    const [first, last] = here.getAllByRole("checkbox")
    await expect(first).toHaveAccessibleName(ANIME_STREAMING.name)
    await expect(first).not.toHaveAttribute("aria-readonly")
    await expect(last).toHaveAccessibleName(UNWANTED.name)
    await expect(last).toHaveAttribute("aria-readonly", "true")
    await expect(
      picker.getByRole("list", { name: "More from the guide" })
    ).toHaveTextContent("Suggested by guide")
  },
})

/** With categories, the rest of the guide keeps them. A list without matches goes away. */
export const FormatsForProfile = meta.story({
  tags: ["behavior"],
  args: {
    instanceFirst: true,
    items: {
      state: "ready",
      items: FORMAT_ITEMS.map((f) => ({
        ...f,
        inInstance: f.added === true || f.name === "IMAX",
      })),
    },
  },
  play: async () => {
    const picker = await panel()
    await expect(
      picker.getByRole("heading", { level: 4, name: "Unwanted" })
    ).toBeVisible()
    await userEvent.type(picker.getByRole("searchbox"), "imax")
    await expect(
      picker.getByRole("list", { name: "Already in this instance" })
    ).toBeVisible()
    await expect(picker.queryByText("More from the guide")).toBeNull()

    // Without its category's heading, an item that only the category matched names it
    await fill(picker.getByRole("searchbox"), "movie")
    const imax = picker.getByText("IMAX").closest("li")
    await expect(imax).toHaveTextContent("Movie Versions")
    await expect(imax?.querySelector("mark")).toHaveTextContent("Movie")
    await fill(picker.getByRole("searchbox"), "unwanted")
    const added = picker.getByText("x265 (HD)").closest("li")
    await expect(added).toHaveTextContent("Unwanted · Added")
  },
})

/** Guide profiles; adding stores them, so the panel waits and shows why it failed. */
export const Profiles = meta.story({
  args: {
    noun: "profiles",
    items: {
      state: "ready",
      items: [HD, UHD, ANIME].map((p) => ({
        id: p.id,
        ...splitGuideName(p.name),
        category: splitGuideName(p.name).category ?? "Standard",
        note: p === HD ? "Already added" : undefined,
      })),
    },
    onAdd: () =>
      Promise.reject(new Error("Cannot reach the Recyclarr server.")),
  },
  play: async () => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "UHD Bluray + WEB" })
    )
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await expect(await picker.findByRole("alert")).toHaveTextContent(
      "Not added"
    )
    await expect(
      picker.getByRole("checkbox", { name: "UHD Bluray + WEB" })
    ).toBeChecked()
  },
})

export const NoMatches = meta.story({
  play: async () => {
    const picker = await panel()
    await fill(picker.getByRole("searchbox"), "dolby")
    await expect(
      picker.getByText('No custom formats match "dolby"')
    ).toBeVisible()
  },
})

export const Loading = meta.story({
  args: { items: { state: "loading" } },
  play: async () => {
    const picker = await panel()
    await expect(picker.getByRole("button", { name: "Add" })).toBeDisabled()
  },
})

export const LoadFailed = meta.story({
  args: {
    items: {
      state: "failed",
      reason: "Cannot reach the Recyclarr server.",
      onRetry: fn(),
    },
  },
  play: async () => {
    const picker = await panel()
    await expect(picker.getByRole("alert")).toHaveTextContent(
      "Cannot load custom formats"
    )
    await expect(
      picker.getByRole("button", { name: "Try again" })
    ).toBeVisible()
  },
})
