import { toast } from "sonner"
import { expect, userEvent, waitFor } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import { Toaster } from "./sonner"

const meta = preview.meta({
  component: Toaster,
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
})

export const Success = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show message" }))
    // The pop-up fades in, so it is in the page before it is visible
    const message = await canvas.findByText("sonarr-main: settings saved")
    await waitFor(() => expect(message).toBeVisible())
  },
})
