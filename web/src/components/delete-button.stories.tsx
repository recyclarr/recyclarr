import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import { deleteInstanceResult } from "@/lib/instance-display"
import { shown } from "@/lib/story-queries"

import preview from "../../.storybook/preview"
import { DeleteButton } from "./delete-button"

const meta = preview.meta({
  component: DeleteButton,
  args: {
    kind: "instance",
    name: "radarr-4k",
    result: deleteInstanceResult("radarr"),
    remove: fn(async () => undefined),
    onDeleted: fn(),
  },
})

export const Default = meta.story({})

/** Nothing is deleted before the user confirms. */
export const Deleted = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }))
    const dialog = within(await shown(screen.findByRole("alertdialog")))
    await expect(args.remove).not.toHaveBeenCalled()
    await userEvent.click(
      dialog.getByRole("button", { name: "Delete instance" })
    )
    await waitFor(() => expect(args.onDeleted).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
  },
})
