import { useState } from "react"
import { expect, userEvent } from "storybook/test"

import preview from "../../../.storybook/preview"
import { NumberInput } from "./number-input"

const meta = preview.meta({
  component: NumberInput,
  args: { "aria-label": "Score", value: "-10000", onChange: () => undefined },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <NumberInput {...args} value={value} onChange={setValue} />
  },
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox")).toHaveValue("-10000")
  },
})

/** Letters, fractions, and a minus after a digit are ignored. */
export const WholeTyped = meta.story({
  tags: ["behavior"],
  args: { value: "" },
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox")
    await userEvent.type(field, "-a1-0b")
    await expect(field).toHaveValue("-10")
    await userEvent.clear(field)
    await userEvent.paste("1.5")
    await expect(field).toHaveValue("")
    await userEvent.paste(" 25 ")
    await expect(field).toHaveValue("25")
  },
})

/** A comma counts as the decimal point; a second point and a minus are ignored. */
export const DecimalTyped = meta.story({
  tags: ["behavior"],
  args: { value: "", decimal: true },
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox")
    await userEvent.type(field, "-12,5.x5")
    await expect(field).toHaveValue("12.55")
  },
})

/** A word in the field gives way to the number typed after it. */
export const WordReplaced = meta.story({
  tags: ["behavior"],
  args: { value: "Unlimited", decimal: true },
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox")
    await userEvent.type(field, "20")
    await expect(field).toHaveValue("20")
  },
})
