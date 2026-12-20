import { Lock } from "lucide-react"
import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { LabelTag, PREVIEW_LABEL } from "./label-tag"

const meta = preview.meta({
  component: LabelTag,
})

/** A preview sync, beside the sync results title and on its Sync history row. */
export const Default = meta.story({
  args: { label: PREVIEW_LABEL },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Preview")).toBeVisible()
  },
})

/** A property of an item, such as an instance that comes from a YAML file. */
export const Property = meta.story({
  args: { label: { text: "YAML", icon: Lock } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("YAML")).toBeVisible()
  },
})
