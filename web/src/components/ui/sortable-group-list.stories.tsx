import { StrictMode, useState } from "react"
import { expect, screen, waitFor, within } from "storybook/test"

import preview from "../../../.storybook/preview"
import { SortableGroupList, type SortableEntry } from "./sortable-group-list"

const QUALITIES: SortableEntry[] = [
  { id: "bluray-1080p", name: "Bluray-1080p", enabled: true },
  {
    id: "web-1080p",
    name: "WEB 1080p",
    enabled: true,
    members: [
      { id: "webdl-1080p", name: "WEBDL-1080p" },
      { id: "webrip-1080p", name: "WEBRip-1080p" },
      { id: "hdtv-1080p", name: "HDTV-1080p" },
    ],
  },
  { id: "bluray-720p", name: "Bluray-720p", enabled: true },
  { id: "webdl-720p", name: "WEBDL-720p", enabled: true },
  { id: "hdtv-720p", name: "HDTV-720p", enabled: false },
  { id: "dvd", name: "DVD", enabled: false },
]

type Canvas = ReturnType<typeof within>
type User = { click: (element: Element) => Promise<void> }
type Keyboard = { keyboard: (keys: string) => Promise<void> }

/** The rows as text: a group reads "WEB 1080p: WEBDL-1080p, WEBRip-1080p". */
function outline(canvas: Canvas) {
  const list = canvas.getByRole("list", { name: "Qualities" })
  return [...list.children].map((row) => {
    const names = [...row.querySelectorAll("[title]")].map((n) => n.textContent)
    const [name, ...members] = names
    return members.length > 0 ? `${name}: ${members.join(", ")}` : name
  })
}

async function pick(user: User, canvas: Canvas, item: string, action: string) {
  await user.click(canvas.getByRole("button", { name: `Actions for ${item}` }))
  await user.click(await screen.findByRole("menuitem", { name: action }))
}

const center = (element: Element) => {
  const box = element.getBoundingClientRect()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

function rowOf(canvas: Canvas, item: string) {
  const row = canvas.getByRole("button", { name: `Drag ${item}` }).closest("li")
  if (!row) throw new Error(`No row for ${item}`)
  return row
}

/** Waits until the row fades, which shows that its drag has started. */
const pickedUp = (canvas: Canvas, item: string) =>
  waitFor(() =>
    expect(Number(getComputedStyle(rowOf(canvas, item)).opacity)).toBeLessThan(
      1
    )
  )

/** Waits for the line that shows a drop would land above the row; a busy browser draws it late. */
const landsAbove = (canvas: Canvas, item: string) =>
  waitFor(() =>
    expect(getComputedStyle(rowOf(canvas, item), "::before").content).not.toBe(
      "none"
    )
  )

/** Waits for the line that shows a drop would land below the last row of a list. */
const landsBelow = (canvas: Canvas, item: string) =>
  waitFor(() =>
    expect(getComputedStyle(rowOf(canvas, item), "::after").content).not.toBe(
      "none"
    )
  )

/** Drags a row by its handle to the place above another row, with real events. */
async function drag(canvas: Canvas, item: string, target: string) {
  const handle = canvas.getByRole("button", { name: `Drag ${item}` })
  const from = center(handle)
  const box = canvas
    .getByRole("button", { name: `Drag ${target}` })
    .getBoundingClientRect()
  const to = { x: from.x, y: box.top + 4 }
  const fire = (type: string, at: { x: number; y: number }) =>
    (type === "pointerdown" ? handle : document).dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        isPrimary: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: at.x,
        clientY: at.y,
      })
    )

  fire("pointerdown", from)
  await pickedUp(canvas, item)
  // dnd-kit can miss a move while it renders, so keep moving, as a hand does, until the line shows
  let nudge = 0
  await waitFor(async () => {
    nudge = 1 - nudge
    fire("pointermove", { x: to.x, y: to.y + nudge })
    await expect(
      getComputedStyle(rowOf(canvas, target), "::before").content
    ).not.toBe("none")
  })
  fire("pointerup", to)
}

/**
 * Presses an arrow key during a keyboard drag and waits until the dragged name moves, because the
 * next key moves on from there.
 */
async function step(user: Keyboard, key: "ArrowUp" | "ArrowDown") {
  const dragged = document.querySelector<HTMLElement>("[data-dnd-overlay]")
  if (!dragged) throw new Error("Nothing is being dragged")
  const place = () => dragged.style.getPropertyValue("--dnd-translate")
  const before = place()
  await user.keyboard(`[${key}]`)
  await waitFor(() => expect(place()).not.toBe(before))
}

const meta = preview.meta({
  component: SortableGroupList,
  // The parent owns the list, as a page does
  render: function Render(args) {
    const [items, setItems] = useState(args.items)
    return (
      <div className="max-w-xl">
        <SortableGroupList
          label={args.label}
          items={items}
          onChange={
            args.onChange &&
            ((next) => {
              setItems(next)
              args.onChange?.(next)
            })
          }
        />
      </div>
    )
  },
  args: { label: "Qualities", items: QUALITIES, onChange: () => {} },
  // The app renders in Strict Mode, whose development replay can break drag and drop
  // (clauderic/dnd-kit#2116)
  decorators: [
    (Story) => (
      <StrictMode>
        <Story />
      </StrictMode>
    ),
  ],
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(outline(canvas)).toEqual([
      "Bluray-1080p",
      "WEB 1080p: WEBDL-1080p, WEBRip-1080p, HDTV-1080p",
      "Bluray-720p",
      "WEBDL-720p",
      "HDTV-720p",
      "DVD",
    ])
  },
})

export const Reordered = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    await drag(canvas, "WEBDL-720p", "Bluray-1080p")
    await waitFor(() =>
      expect(outline(canvas).slice(0, 2)).toEqual([
        "WEBDL-720p",
        "Bluray-1080p",
      ])
    )
  },
})

export const GroupCreated = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    await pick(userEvent, canvas, "Bluray-720p", "Group with WEBDL-720p")
    const field = await canvas.findByRole("textbox", { name: "Group name" })
    await waitFor(() => expect(field).toHaveFocus())
    await userEvent.clear(field)
    await userEvent.type(field, "WEB 1080p{Enter}")
    await expect(field).toHaveAccessibleDescription("Already used")
    await userEvent.clear(field)
    await userEvent.type(field, "720p{Enter}")
    await waitFor(() =>
      expect(outline(canvas)).toContain("720p: Bluray-720p, WEBDL-720p")
    )
  },
})

export const GroupMemberAdded = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    await drag(canvas, "Bluray-720p", "WEBRip-1080p")
    await waitFor(() =>
      expect(outline(canvas)).toContain(
        "WEB 1080p: WEBDL-1080p, Bluray-720p, WEBRip-1080p, HDTV-1080p"
      )
    )
  },
})

export const GroupMemberRemoved = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    await pick(userEvent, canvas, "HDTV-1080p", "Move out of group")
    await expect(outline(canvas).slice(1, 3)).toEqual([
      "WEB 1080p: WEBDL-1080p, WEBRip-1080p",
      "HDTV-1080p",
    ])
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "Actions for HDTV-1080p" })
      ).toHaveFocus()
    )
    // A group left with one quality becomes that quality
    await drag(canvas, "WEBRip-1080p", "Bluray-1080p")
    await waitFor(() =>
      expect(outline(canvas).slice(0, 4)).toEqual([
        "WEBRip-1080p",
        "Bluray-1080p",
        "WEBDL-1080p",
        "HDTV-1080p",
      ])
    )
  },
})

export const GroupSplit = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    await pick(userEvent, canvas, "WEB 1080p", "Split group")
    await expect(outline(canvas).slice(0, 4)).toEqual([
      "Bluray-1080p",
      "WEBDL-1080p",
      "WEBRip-1080p",
      "HDTV-1080p",
    ])
  },
})

export const TurnedOff = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    const group = canvas.getByRole("checkbox", { name: "WEB 1080p" })
    await userEvent.click(group)
    await expect(group).not.toBeChecked()
  },
})

export const NotInService = meta.story({
  args: {
    items: QUALITIES.map((entry) =>
      entry.id === "bluray-720p" ? { ...entry, mark: "Not in Sonarr" } : entry
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Not in Sonarr")).toBeVisible()
  },
})

export const KeyboardReorder = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("button", { name: "Drag DVD" }).focus()
    await userEvent.keyboard("[Space]")
    await pickedUp(canvas, "DVD")
    await step(userEvent, "ArrowUp")
    await landsAbove(canvas, "HDTV-720p")
    await step(userEvent, "ArrowUp")
    await landsAbove(canvas, "WEBDL-720p")
    await userEvent.keyboard("[Space]")
    await waitFor(() =>
      expect(outline(canvas).slice(3)).toEqual([
        "DVD",
        "WEBDL-720p",
        "HDTV-720p",
      ])
    )
  },
})

/** Going down, the keyboard stops last in a group and then right after the group. */
export const KeyboardPastGroup = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("button", { name: "Drag Bluray-1080p" }).focus()
    await userEvent.keyboard("[Space]")
    await pickedUp(canvas, "Bluray-1080p")
    for (const next of ["WEBDL-1080p", "WEBRip-1080p", "HDTV-1080p"]) {
      await step(userEvent, "ArrowDown")
      await landsAbove(canvas, next)
    }
    await step(userEvent, "ArrowDown")
    await landsBelow(canvas, "HDTV-1080p")
    await step(userEvent, "ArrowDown")
    await landsAbove(canvas, "Bluray-720p")
    await userEvent.keyboard("[Space]")
    await waitFor(() =>
      expect(outline(canvas).slice(0, 3)).toEqual([
        "WEB 1080p: WEBDL-1080p, WEBRip-1080p, HDTV-1080p",
        "Bluray-1080p",
        "Bluray-720p",
      ])
    )
  },
})

/** Going up from below a group, the keyboard stops last in the group first. */
export const KeyboardIntoGroupEnd = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("button", { name: "Drag Bluray-720p" }).focus()
    await userEvent.keyboard("[Space]")
    await pickedUp(canvas, "Bluray-720p")
    await step(userEvent, "ArrowUp")
    await landsBelow(canvas, "HDTV-1080p")
    await userEvent.keyboard("[Space]")
    await waitFor(() =>
      expect(outline(canvas)[1]).toBe(
        "WEB 1080p: WEBDL-1080p, WEBRip-1080p, HDTV-1080p, Bluray-720p"
      )
    )
  },
})

export const ReadOnly = meta.story({
  args: { onChange: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument()
    await expect(canvas.queryByRole("checkbox")).not.toBeInTheDocument()
    await expect(canvas.getByText("WEBRip-1080p")).toBeVisible()
  },
})
