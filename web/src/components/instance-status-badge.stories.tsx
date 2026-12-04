import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { InstanceStatusBadge } from "./instance-status-badge"

const meta = preview.meta({
  component: InstanceStatusBadge,
  argTypes: {
    kind: {
      control: "select",
      options: ["healthy", "partial", "error", "syncing"],
    },
  },
})

/** The last sync succeeded. */
export const Default = meta.story({
  args: { kind: "healthy" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Healthy")).toBeVisible()
  },
})

/** The last sync finished, but some changes were not applied. */
export const Partial = meta.story({
  args: { kind: "partial" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Partial")).toBeVisible()
  },
})

/** The settings have errors, or the last sync failed. */
export const ErrorState = meta.story({
  name: "Error",
  args: { kind: "error" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Error")).toBeVisible()
  },
})

/** A sync that includes the instance waits or runs. */
export const Syncing = meta.story({
  args: { kind: "syncing" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Syncing")).toBeVisible()
  },
})
