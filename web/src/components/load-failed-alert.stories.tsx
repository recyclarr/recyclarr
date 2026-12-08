import { expect, fn } from "storybook/test"

import preview from "../../.storybook/preview"
import { LoadFailedAlert } from "./load-failed-alert"

const meta = preview.meta({
  component: LoadFailedAlert,
  args: {
    title: "Cannot load instances",
    reason:
      "Cannot reach the Recyclarr server. Check that it runs, then try again.",
    retrying: false,
    onRetry: fn(),
  },
})

/** Try again asks for the data once more. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expect(args.onRetry).toHaveBeenCalled()
  },
})

/** While the retry runs, its button is disabled. */
export const Retrying = meta.story({
  args: { retrying: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Try again" })
    ).toBeDisabled()
  },
})
