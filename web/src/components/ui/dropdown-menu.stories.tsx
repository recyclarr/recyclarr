import { EllipsisVertical } from "lucide-react"
import { expect, screen, waitFor } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu"

const meta = preview.meta({
  component: DropdownMenu,
  parameters: { docs: { story: { inline: false, height: "240px" } } },
  render: (args) => (
    <DropdownMenu {...args}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Actions for radarr-4k">
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-48">
        <DropdownMenuItem>Sync now</DropdownMenuItem>
        <DropdownMenuItem disabled>Move up</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
})

export const Open = meta.story({
  // A modal menu hides the page from screen readers, which the accessibility check reports
  args: { modal: false },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Actions for radarr-4k" })
    )
    const item = await screen.findByRole("menuitem", { name: "Sync now" })
    await waitFor(() => expect(item).toBeVisible())
  },
})

export const Closed = meta.story()
