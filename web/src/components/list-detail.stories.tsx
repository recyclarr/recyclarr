import { useState } from "react"
import { expect, screen, userEvent, within } from "storybook/test"

import { pickInSplit, SELECT_OPEN, shown } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { CountLine } from "./count-line"
import { InstanceStatusBadge } from "./instance-status-badge"
import { ListDetail, type ListDetailItem } from "./list-detail"
import { PageHeader } from "./page-header"
import { TextLink } from "./text-link"
import { TooltipProvider } from "./ui/tooltip"

const item = (name: string, kind: "error" | "healthy"): ListDetailItem => ({
  key: name,
  name,
  status: <InstanceStatusBadge kind={kind} />,
  line: <CountLine counts={[{ text: "Radarr" }, { text: "3 changes" }]} />,
  action: (
    <TextLink to="/instances" search={{ instance: name }}>
      Go to instance
    </TextLink>
  ),
  content: <p>The details of {name}.</p>,
})

const ITEMS = [
  item("radarr-4k", "error"),
  // The list marks warnings and notes; the detail's counts say what they are
  {
    ...item("radarr-main", "healthy"),
    outcomes: { error: 0, warning: 1, info: 0 },
  },
  item("sonarr-main", "healthy"),
]

/**
 * The split under a page header, which its dropdown joins on a phone. The picked item is held in
 * state, as a page holds it in its address.
 */
function Split(props: { picked?: string; items?: ListDetailItem[] }) {
  const [picked, setPicked] = useState(props.picked)
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Sync results" />
      <ListDetail
        label="Instances"
        items={props.items ?? ITEMS}
        picked={picked}
        onPick={setPicked}
      />
    </div>
  )
}

const meta = preview.meta({
  component: Split,
  decorators: [
    withStoryRouter,
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
})

/**
 * The picked item's details show beside the list; before a pick, the first item's. An item's
 * warning or note icon shows in the list only, since its details count them in words.
 */
export const Default = meta.story({
  args: { picked: "radarr-main" },
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: /^radarr-main/ })
    await expect(
      within(button).getByRole("img", { name: "1 warning" })
    ).toBeVisible()
    const heading = await canvas.findByRole("heading", {
      level: 2,
      name: "radarr-main",
    })
    await expect(heading).toBeVisible()
    const detail = heading.closest("section")
    if (!detail) throw new Error("No detail around radarr-main")
    await expect(within(detail).queryByRole("img")).toBeNull()
    await expect(canvas.getByText("The details of radarr-main.")).toBeVisible()
  },
})

/** Picking an item in the list shows its details. */
export const Picked = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^radarr-main/ }))
    await expect(
      await canvas.findByText("The details of radarr-main.")
    ).toBeVisible()
  },
})

/** The list marks an item whose details hold settings with errors. */
export const Errors = meta.story({
  args: {
    items: [
      { key: "general", name: "General", content: <p>The name.</p> },
      { key: "sizes", name: "Sizes", errors: 2, content: <p>The sizes.</p> },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Sizes 2 errors" })
    ).toBeVisible()
  },
})

const PHONE = { viewport: { value: "mobile1", isRotated: false } }

/** On a phone, a dropdown takes the place of the list and shows the picked item's marks. */
export const Phone = meta.story({
  args: { picked: "radarr-main" },
  globals: PHONE,
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("navigation")).toBeNull()
    await expect(canvas.getByText("The details of radarr-main.")).toBeVisible()
    const items = canvas.getByRole("combobox", { name: "Instances" })
    await expect(items).toHaveTextContent(/^radarr-main\s*Healthy/)
    await expect(
      within(items).getByRole("img", { name: "1 warning" })
    ).toBeVisible()
  },
})

/** On a phone, picking an item in the dropdown shows its details. */
export const PhonePicked = meta.story({
  tags: ["behavior"],
  globals: PHONE,
  play: async ({ canvas }) => {
    await pickInSplit("Instances", /^radarr-main/)
    await expect(canvas.getByText("The details of radarr-main.")).toBeVisible()
  },
})

/** Open, the dropdown shows the marks of every item, as the list does; a long name is cut. */
export const PhoneOpen = meta.story({
  args: {
    items: [
      ...ITEMS,
      item("radarr-4k-hdr-remux-living-room-media-server-primary", "healthy"),
    ],
  },
  globals: PHONE,
  parameters: SELECT_OPEN,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Instances" }))
    await shown(
      screen.findByRole("option", { name: "radarr-main Healthy 1 warning" })
    )
  },
})
