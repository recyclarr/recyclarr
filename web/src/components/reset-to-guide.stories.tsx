import { expect, fn, userEvent } from "storybook/test"

import preview from "../../.storybook/preview"
import { ResetToGuide } from "./reset-to-guide"
import { TooltipProvider } from "./ui/tooltip"

const meta = preview.meta({
  component: ResetToGuide,
  args: { subject: "qualities", onReset: fn() },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
})

export const Default = meta.story({
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Reset to guide: qualities" })
    )
    await expect(args.onReset).toHaveBeenCalled()
  },
})

/** The icon alone, at the end of a table row. */
export const Compact = meta.story({
  args: { subject: "Bluray-1080p", compact: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Reset to guide: Bluray-1080p" })
    ).toBeVisible()
  },
})
