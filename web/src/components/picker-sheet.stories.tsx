import { useState } from "react"
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import { splitGuideName } from "@/lib/guide-config"
import {
  ANIME,
  GUIDE_FORMATS,
  GUIDE_GROUPS,
  HD,
  OWN,
  PROFILES,
  UHD,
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
  ...splitGuideName(g.name),
  added: g.onByDefault,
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
    useIn: { profiles: PROFILES },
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

/** Opens the list of profiles, checks or unchecks some, and closes it with Escape. */
async function togglePicks(
  picker: Awaited<ReturnType<typeof panel>>,
  button: string,
  profiles: string[]
) {
  await userEvent.click(picker.getByRole("button", { name: button }))
  const list = within(await screen.findByRole("dialog", { name: "Use in" }))
  for (const name of profiles) {
    await userEvent.click(list.getByRole("checkbox", { name }))
  }
  await userEvent.keyboard("{Escape}")
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Use in" })).toBeNull()
  )
}

/** Items the instance already has are checked and locked. */
export const CustomFormats = meta.story({
  play: async () => {
    const picker = await panel()
    await expect(
      picker.getByRole("checkbox", { name: "x265 (HD)" })
    ).toBeDisabled()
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

    await togglePicks(picker, "Use in No profiles", [HD.name, OWN.name])
    await expect(
      picker.getByRole("button", { name: "Use in 2 profiles" })
    ).toHaveFocus()

    await userEvent.click(picker.getByRole("button", { name: "Add 2" }))
    await expect(args.onAdd).toHaveBeenCalledWith([
      { id: "imax", profiles: [HD.id, OWN.id] },
      { id: "freeleech", profiles: [HD.id, OWN.id] },
    ])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await userEvent.click(screen.getByRole("button", { name: "Open" }))
    const again = await panel()
    await expect(
      again.getByRole("checkbox", { name: "IMAX" })
    ).not.toBeChecked()
  },
})

const GROUPS = {
  noun: "groups",
  items: { state: "ready" as const, items: GROUP_ITEMS },
  useIn: {
    profiles: PROFILES,
    suggested: (id: string) =>
      GUIDE_GROUPS.find((g) => g.id === id)?.suggestedProfiles ?? [],
  },
}

/** Groups go to the profiles the guide suggests, unless the user chooses others. */
export const Groups = meta.story({
  args: GROUPS,
  play: async () => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Movie Versions" })
    )
    await expect(
      picker.getByRole("radio", { name: "Suggested profiles" })
    ).toBeChecked()
  },
})

/** Each group goes to its own suggested profiles. */
export const GroupsAdded = meta.story({
  tags: ["behavior"],
  args: GROUPS,
  play: async ({ args }) => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Movie Versions" })
    )
    await userEvent.click(picker.getByRole("checkbox", { name: "Anime" }))
    await userEvent.click(picker.getByRole("button", { name: "Add 2" }))
    await expect(args.onAdd).toHaveBeenCalledWith([
      { id: "movie-versions", profiles: [HD.id, UHD.id] },
      { id: "streaming-anime", profiles: [ANIME.id] },
    ])
  },
})

/** Choosing needs a profile. The suggestions stay one click away, and the picks survive that. */
export const GroupsChosen = meta.story({
  tags: ["behavior"],
  args: GROUPS,
  play: async ({ args }) => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Movie Versions" })
    )
    const choose = picker.getByRole("radio", { name: "Choose profiles" })
    await userEvent.click(choose)
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await expect(
      picker.getByRole("button", { name: "Use in Pick profiles" })
    ).toHaveAccessibleDescription("Pick at least one profile")
    await expect(args.onAdd).not.toHaveBeenCalled()

    await togglePicks(picker, "Use in Pick profiles", [OWN.name])
    await userEvent.click(
      picker.getByRole("radio", { name: "Suggested profiles" })
    )
    await expect(picker.queryByRole("button", { name: /^Use in/ })).toBeNull()
    await userEvent.click(choose)
    await expect(
      picker.getByRole("button", { name: `Use in ${OWN.name}` })
    ).toBeVisible()
  },
})

/** The instance has none of the profiles that the guide suggests for the group. */
export const NoSuggestions = meta.story({
  args: { ...GROUPS, useIn: { ...GROUPS.useIn, suggested: () => [] } },
  play: async () => {
    const picker = await panel()
    await userEvent.click(
      picker.getByRole("checkbox", { name: "Movie Versions" })
    )
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await expect(
      picker.getByText(
        "Choose profiles. The guide suggests none of yours for Movie Versions."
      )
    ).toBeVisible()
  },
})

/** Guide profiles; adding stores them, so the panel waits and shows why it failed. */
export const Profiles = meta.story({
  args: {
    noun: "profiles",
    useIn: undefined,
    items: {
      state: "ready",
      items: [HD, UHD, ANIME].map((p) => ({
        id: p.id,
        ...splitGuideName(p.name),
        category: splitGuideName(p.name).category ?? "Standard",
        added: p === HD,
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
