import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { InstanceDisabledBadge } from "./instance-disabled-badge"

const meta = preview.meta({
  component: InstanceDisabledBadge,
})

/** A disabled instance: scheduled syncs and Sync all skip it. */
export const Disabled = meta.story({
  args: { enabled: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Disabled")).toBeVisible()
  },
})

/** An enabled instance shows no badge. */
export const Enabled = meta.story({
  tags: ["behavior"],
  args: { enabled: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.textContent).toBe("")
  },
})
