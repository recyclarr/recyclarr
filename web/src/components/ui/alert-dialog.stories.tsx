import type { Meta, StoryObj } from "@storybook/react-vite"
import { Trash2 } from "lucide-react"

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

const meta = {
  component: AlertDialog,
  parameters: {
    docs: {
      description: {
        component: [
          "Asks the user to confirm an action that removes data or cannot be undone. The title",
          "names the item and the action; the description says what happens. The confirm button",
          "uses the `destructive` variant and repeats the action. Cancel changes nothing.",
          "When the action can fail, use a plain `Button` in place of `AlertDialogAction` so the",
          "dialog stays open to show the failure.",
        ].join(" "),
      },
    },
  },
  render: (args) => (
    <AlertDialog {...args}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Delete radarr-4k">
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete radarr-4k?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes it from your config.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
} satisfies Meta<typeof AlertDialog>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}

export const Open: Story = {
  args: { defaultOpen: true },
  // An open dialog covers the page, so the docs page shows it in its own frame
  parameters: { docs: { story: { inline: false, height: "320px" } } },
}
