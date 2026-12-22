import { useState } from "react"
import { expect, userEvent, within } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { CountLine } from "./count-line"
import { InstanceStatusBadge } from "./instance-status-badge"
import { ListDetail, type ListDetailItem } from "./list-detail"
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

/** The split with its picked item held in state, as a page holds it in its address. */
function Split(props: { picked?: string; items?: ListDetailItem[] }) {
  const [picked, setPicked] = useState(props.picked)
  return (
    <ListDetail
      label="Instances"
      backLabel="All instances"
      items={props.items ?? ITEMS}
      picked={picked}
      onPick={setPicked}
    />
  )
}

/** Expects `action` visible on the line of `back`: their vertical centers match. */
async function expectSameLine(back: HTMLElement, action: HTMLElement) {
  await expect(action).toBeVisible()
  const center = (e: HTMLElement) => {
    const box = e.getBoundingClientRect()
    return box.top + box.height / 2
  }
  await expect(Math.abs(center(back) - center(action))).toBeLessThan(2)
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
 * Before a pick: a wide split shows the first item beside the list; a narrow one shows the list
 * alone. Picking an item shows its details. An item's warning or note icon shows in the list only,
 * since its details count them in words.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: /^radarr-main/ })
    await expect(
      within(button).getByRole("img", { name: "1 warning" })
    ).toBeVisible()
    await userEvent.click(button)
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

/** An item picked from the address shows at once, its list row selected. */
export const Picked = meta.story({
  args: { picked: "sonarr-main" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 2, name: "sonarr-main" })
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

/**
 * On a phone, the picked item replaces the list; its action shares the back button's line, and
 * the back button shows the list again.
 */
export const Phone = meta.story({
  args: { picked: "radarr-4k" },
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas }) => {
    const back = canvas.getByRole("button", { name: "All instances" })
    await expectSameLine(
      back,
      canvas.getByRole("link", { name: /Go to instance/ })
    )
    await userEvent.click(back)
    await expect(
      canvas.getByRole("navigation", { name: "Instances" })
    ).toBeVisible()
  },
})
