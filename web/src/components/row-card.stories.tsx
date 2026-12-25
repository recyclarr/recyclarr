import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { RowCard } from "./row-card"
import { Button } from "./ui/button"

const meta = preview.meta({
  component: RowCard,
  args: {
    label: "Unwanted Formats",
    title: "Unwanted Formats",
    action: (
      <Button variant="outline" size="sm">
        Remove
      </Button>
    ),
    children: ["3D", "BR-DISK", "LQ"].map((name) => (
      <li key={name} className="py-2">
        {name}
      </li>
    )),
  },
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Unwanted Formats" })
    ).toBeVisible()
  },
})

/** Without a name of its own, the group is only its rows; the section's heading names it. */
export const Untitled = meta.story({
  args: { label: "Added individually", title: undefined, action: undefined },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("list", { name: "Added individually" })
    ).toBeVisible()
  },
})
