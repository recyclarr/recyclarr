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
        onClick={() => toast.success("sonarr-main: saved")}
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
    const message = await canvas.findByText("sonarr-main: saved")
    await waitFor(() => expect(message).toBeVisible())
  },
})

/** A saved change that Radarr does not have yet says when it gets it. */
export const WithDescription = meta.story({
  render: (args) => (
    <>
      <Button
        variant="outline"
        onClick={() =>
          toast.success("radarr-4k: Custom Formats saved", {
            description: "The next sync applies this to Radarr.",
          })
        }
      >
        Show message
      </Button>
      <Toaster {...args} />
    </>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show message" }))
    const next = await canvas.findByText(
      "The next sync applies this to Radarr."
    )
    await waitFor(() => expect(next).toBeVisible())
  },
})
