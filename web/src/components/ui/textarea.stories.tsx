import { expect, userEvent } from "storybook/test"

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
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox", { name: "Names, one per line" })
    await userEvent.type(field, "IMAX{enter}Hybrid")
    await expect(field).toHaveValue("IMAX\nHybrid")
  },
})

export const Invalid = meta.story({
  args: { defaultValue: "^(HDR", "aria-invalid": true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toBeInvalid()
  },
})
