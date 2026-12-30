import { Trash2 } from "lucide-react"

import preview from "../../../.storybook/preview"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog"
import { Button } from "./button"

const meta = preview.meta({
  component: AlertDialog,
  render: (args) => (
    <AlertDialog {...args}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Delete radarr-4k">
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete instance from Recyclarr?</AlertDialogTitle>
          <AlertDialogDescription>
            &quot;radarr-4k&quot; and its settings will be deleted from
            Recyclarr. Radarr itself does not change.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive">
            Delete instance
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
})

export const Open = meta.story({
  args: { defaultOpen: true },
  // An open dialog covers the page, so the docs page shows it in its own frame
  parameters: { docs: { story: { inline: false, height: "320px" } } },
})
