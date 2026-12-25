import { expect, fn, screen, userEvent } from "storybook/test"

import preview from "../../.storybook/preview"
import { DefaultValue, ResetToDefault } from "./reset-to-default"
import { TooltipProvider } from "./ui/tooltip"

const meta = preview.meta({
  component: ResetToDefault,
  args: { subject: "BR-DISK score", value: "-10000", onReset: fn() },
  render: (args) => (
    <div className="flex items-center gap-1">
      {args.value && <DefaultValue value={args.value} />}
      <ResetToDefault {...args} />
    </div>
  ),
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
})

/** The tooltip says what the value returns to. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await userEvent.hover(
      canvas.getByRole("button", { name: "Reset BR-DISK score to -10000" })
    )
    await expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Reset to -10000"
    )
  },
})
