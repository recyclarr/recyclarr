import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { CountLine } from "./count-line"

const meta = preview.meta({
  component: CountLine,
  args: {
    counts: [
      { text: "1 error", tone: "bad" },
      { text: "2 warnings", tone: "attention" },
      { text: "1 note" },
      { text: "6 created" },
      { text: "3 updated" },
    ],
  },
})

/** Problem counts in their status color, then other counts in gray, joined by middle dots. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("1 error")).toBeVisible()
    await expect(canvas.getByText("6 created")).toBeVisible()
  },
})

/** Without counts the line renders nothing. */
export const Empty = meta.story({
  tags: ["behavior"],
  args: { counts: [] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toBe("")
  },
})
