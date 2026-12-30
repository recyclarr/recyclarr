import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Label } from "./label"
import { Textarea } from "./textarea"

const meta = preview.meta({
  component: Textarea,
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-2">
      <Label htmlFor="names">Names, one per line</Label>
      <Textarea id="names" {...args} />
    </div>
  ),
})

export const Default = meta.story({
  args: { defaultValue: "IMAX\nHybrid" },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("textbox", { name: "Names, one per line" })
    ).toHaveValue("IMAX\nHybrid")
  },
})

/** A list the user can read and copy but not change, such as one that comes from a YAML file. */
export const ReadOnly = meta.story({
  args: { defaultValue: "IMAX\nHybrid", readOnly: true },
})

export const Invalid = meta.story({
  args: { defaultValue: "^(HDR", "aria-invalid": true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toBeInvalid()
  },
})
