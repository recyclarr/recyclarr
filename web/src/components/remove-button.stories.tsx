import { expect, fn } from "storybook/test"

import preview from "../../.storybook/preview"
import { RemoveButton } from "./remove-button"
import { TooltipProvider } from "./ui/tooltip"

const meta = preview.meta({
  component: RemoveButton,
  args: { label: "Delete Kids 720p", onClick: fn() },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Delete Kids 720p" })
    ).toBeEnabled()
  },
})
