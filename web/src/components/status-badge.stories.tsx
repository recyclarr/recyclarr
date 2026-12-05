import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { StatusBadge } from "./status-badge"

const meta = preview.meta({
  component: StatusBadge,
  argTypes: {
    tone: {
      control: "select",
      options: ["good", "attention", "bad", "running", "waiting", "neutral"],
    },
  },
})

/** Something worked. */
export const Default = meta.story({
  args: { tone: "good", label: "Succeeded" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Succeeded")).toBeVisible()
  },
})

/** Something needs a look but still works. */
export const Attention = meta.story({
  args: { tone: "attention", label: "Partial" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Partial")).toBeVisible()
  },
})

/** Something failed. */
export const Bad = meta.story({
  args: { tone: "bad", label: "Failed" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Failed")).toBeVisible()
  },
})

/** Something runs now; the icon spins. */
export const Running = meta.story({
  args: { tone: "running", label: "Syncing" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Syncing")).toBeVisible()
  },
})

/** Something waits its turn. */
export const Waiting = meta.story({
  args: { tone: "waiting", label: "Waiting" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Waiting")).toBeVisible()
  },
})

/** Something did not run, so there is nothing to judge. */
export const Neutral = meta.story({
  args: { tone: "neutral", label: "Skipped" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Skipped")).toBeVisible()
  },
})
