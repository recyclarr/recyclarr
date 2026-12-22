import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { ErrorMark } from "./error-mark"
import { TooltipProvider } from "./ui/tooltip"

const meta = preview.meta({
  component: ErrorMark,
  args: { count: 2 },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
})

/** Its hover text and accessible name count the errors. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "2 errors" })).toBeVisible()
  },
})
