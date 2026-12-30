import { useState } from "react"
import { expect, userEvent } from "storybook/test"

import preview from "../../.storybook/preview"
import { CheckList } from "./check-list"

const meta = preview.meta({
  component: CheckList,
  args: {
    heading: "Unwanted",
    items: [
      {
        id: "br-disk",
        name: "BR-DISK",
        checked: true,
        note: "Added",
        locked: true,
      },
      { id: "lq", name: "LQ", checked: true },
      { id: "3d", name: "3D", checked: false },
    ],
    onChange: () => {},
  },
  render: function Render(args) {
    const [items, setItems] = useState(args.items)
    return (
      <CheckList
        {...args}
        items={items}
        onChange={(id, checked) =>
          setItems(items.map((i) => (i.id === id ? { ...i, checked } : i)))
        }
      />
    )
  },
})

/** A line the user cannot change says why. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", { name: "BR-DISK" })
    ).toHaveAttribute("aria-readonly", "true")
  },
})

/** The name is part of the checkbox's click area. */
export const NameClicked = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByText("LQ"))
    await expect(canvas.getByRole("checkbox", { name: "LQ" })).not.toBeChecked()
  },
})
