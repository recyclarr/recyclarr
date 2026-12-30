import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Checkbox } from "./checkbox"
import { Label } from "./label"

const meta = preview.meta({
  component: Checkbox,
  render: (args) => (
    <div className="flex items-center gap-2">
      <Checkbox id="enabled" {...args} />
      <Label htmlFor="enabled">Enabled</Label>
    </div>
  ),
})

export const Checked = meta.story({
  args: { defaultChecked: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", { name: "Enabled" })
    ).toBeChecked()
  },
})

export const Unchecked = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("checkbox", { name: "Enabled" })
    ).not.toBeChecked()
  },
})

export const Disabled = meta.story({ args: { disabled: true } })

/** A choice the user can read but not make, such as a setting that comes from a YAML file. */
export const ReadOnly = meta.story({
  args: { defaultChecked: true, readOnly: true },
  play: async ({ canvas, userEvent }) => {
    const checkbox = canvas.getByRole("checkbox", { name: "Enabled" })
    await expect(checkbox).toHaveAttribute("aria-readonly", "true")
    await userEvent.click(canvas.getByText("Enabled"))
    await userEvent.type(checkbox, " ")
    await expect(checkbox).toBeChecked()
  },
})

export const ReadOnlyUnchecked = meta.story({ args: { readOnly: true } })
