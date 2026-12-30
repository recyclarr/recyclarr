import { expect, fn, userEvent, waitFor, within } from "storybook/test"

import { deleteInstanceResult } from "@/lib/instance-display"
import { body, shown, type PlayContext } from "@/lib/story-queries"

import preview from "../../.storybook/preview"
import { DeleteDialog } from "./delete-dialog"

const meta = preview.meta({
  component: DeleteDialog,
  parameters: {
    docs: {
      // The dialog covers the page, so each story gets its own frame
      story: { inline: false, height: "480px" },
    },
  },
  args: {
    kind: "instance",
    name: "radarr-4k",
    result: deleteInstanceResult("radarr"),
    open: true,
    onOpenChange: fn(),
    remove: fn(async () => undefined),
    onDeleted: fn(),
  },
})

/** The open dialog. It renders outside the story root. */
async function dialogOf({ canvasElement }: PlayContext) {
  return within(await shown(body(canvasElement).findByRole("alertdialog")))
}

async function confirm(context: PlayContext) {
  const dialog = await dialogOf(context)
  await userEvent.click(dialog.getByRole("button", { name: "Delete instance" }))
  return dialog
}

/** The title says what kind of item it is; the text names it and says what deleting it does. */
export const Default = meta.story({
  play: async (context) => {
    const dialog = await dialogOf(context)
    await expect(
      dialog.getByRole("heading", { name: "Delete instance from Recyclarr?" })
    ).toBeVisible()
    await expect(
      dialog.getByText(
        '"radarr-4k" and its settings will be deleted from Recyclarr. Radarr itself does not change.'
      )
    ).toBeVisible()
  },
})

/** While the delete runs, the dialog stays and its buttons are disabled. */
export const Deleting = meta.story({
  args: { remove: fn(() => new Promise<never>(() => {})) },
  play: async (context) => {
    const dialog = await confirm(context)
    await expect(
      dialog.getByRole("button", { name: "Deleting" })
    ).toBeDisabled()
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled()
  },
})

/** A finished delete tells the page, which closes the dialog and updates the list. */
export const Deleted = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    await confirm(context)
    await waitFor(() => expect(context.args.onDeleted).toHaveBeenCalled())
  },
})

/** The delete cannot reach the server: the dialog stays with the reason. */
export const DeleteFailed = meta.story({
  args: { remove: fn(() => Promise.reject(new TypeError("Failed to fetch"))) },
  play: async (context) => {
    const dialog = await confirm(context)
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
    await expect(context.args.onDeleted).not.toHaveBeenCalled()
  },
})
