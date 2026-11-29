import type { Meta, StoryObj } from "@storybook/react-vite"
import { toast } from "sonner"
import { expect, userEvent, waitFor } from "storybook/test"

import { Button } from "./button"
import { Toaster } from "./sonner"

const meta = {
  component: Toaster,
  parameters: {
    docs: {
      description: {
        component: [
          "A short pop-up message for a success, such as a finished save or sync. It fades out",
          "on its own. Call `toast.success()` from `sonner`; `AppFrame` already renders the",
          "`Toaster`. Name the item and the outcome. Failures use an `Alert` on the page instead.",
        ].join(" "),
      },
    },
  },
  render: (args) => (
    <>
      <Button
        variant="outline"
        onClick={() => toast.success("sonarr-main: settings saved")}
      >
        Show message
      </Button>
      <Toaster {...args} />
    </>
  ),
} satisfies Meta<typeof Toaster>

export default meta
type Story = StoryObj<typeof meta>

export const Success: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show message" }))
    // The pop-up fades in, so it is in the page before it is visible
    const message = await canvas.findByText("sonarr-main: settings saved")
    await waitFor(() => expect(message).toBeVisible())
  },
}
