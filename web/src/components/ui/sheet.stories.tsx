import type { Meta, StoryObj } from "@storybook/react-vite"

import { Button } from "./button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet"

const meta = {
  component: Sheet,
  parameters: {
    docs: {
      description: {
        component: [
          "A panel that slides in over the page from one edge. `AppFrame` uses it for the",
          "navigation on phones. Every sheet has a `SheetTitle` for screen readers.",
        ].join(" "),
      },
    },
  },
  render: (args) => (
    <Sheet {...args}>
      <SheetTrigger asChild>
        <Button variant="outline">Open panel</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>radarr-4k</SheetTitle>
          <SheetDescription>
            Radarr v5, unreachable since 2 days.
          </SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
} satisfies Meta<typeof Sheet>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}

export const Open: Story = {
  args: { defaultOpen: true },
  // An open sheet covers the page, so the docs page shows it in its own frame
  parameters: { docs: { story: { inline: false, height: "320px" } } },
}
