import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { SearchMatch } from "./search-match"

const meta = preview.meta({
  component: SearchMatch,
  args: { text: "LQ (Release Title)", term: "(rel" },
})

/** The search ignores case and takes every character literally. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("(Rel").tagName).toBe("MARK")
  },
})
