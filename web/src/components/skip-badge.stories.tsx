import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { SkipBadge } from "./skip-badge"

const meta = preview.meta({
  component: SkipBadge,
  args: { reason: "customFormatReferenceMismatch" },
})

export const KnownReason = meta.story({})

/** A reason this version of the page does not know. */
export const OtherReason = meta.story({
  tags: ["behavior"],
  args: { reason: "somethingNew" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Skipped by syncs")).toBeVisible()
  },
})
