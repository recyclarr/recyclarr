import { useState } from "react"
import { expect, userEvent } from "storybook/test"

import preview from "../../.storybook/preview"
import { CheckList } from "./check-list"

const meta = preview.meta({
  component: CheckList,
  args: {
    heading: "Used by",
    items: [
      { id: "hd", name: "HD Bluray + WEB", checked: true },
      {
        id: "uhd",
        name: "UHD Bluray + WEB",
        checked: false,
        warning: "Removes 2 custom scores",
      },
      { id: "anime", name: "Anime", checked: true, note: "Required" },
    ],
    onChange: () => {},
  },
  render: function Render(args) {
    const [items, setItems] = useState(args.items)
    return (
      <CheckList
        {...args}
        items={items}
        onChange={
          args.onChange &&
          ((id, checked) =>
            setItems(items.map((i) => (i.id === id ? { ...i, checked } : i))))
        }
      />
    )
  },
})

/** A warning describes its checkbox. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", { name: "UHD Bluray + WEB" })
    ).toHaveAccessibleDescription("Removes 2 custom scores")
  },
})

/** The name is part of the checkbox's click area. */
export const NameClicked = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByText("HD Bluray + WEB"))
    await expect(
      canvas.getByRole("checkbox", { name: "HD Bluray + WEB" })
    ).not.toBeChecked()
  },
})

/** A line the user cannot change says why. */
export const Locked = meta.story({
  args: {
    heading: "Custom formats",
    items: [
      {
        id: "br-disk",
        name: "BR-DISK",
        checked: true,
        note: "Required",
        locked: true,
      },
      { id: "lq", name: "LQ", checked: true },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", { name: "BR-DISK" })
    ).toBeDisabled()
  },
})

/** For a YAML instance: text only. */
export const ReadOnly = meta.story({
  args: { onChange: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("checkbox")).toBeNull()
    await expect(canvas.getByText("HD Bluray + WEB")).toBeVisible()
  },
})
