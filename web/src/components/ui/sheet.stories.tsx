import preview from "../../../.storybook/preview"
import { Button } from "./button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet"

const meta = preview.meta({
  component: Sheet,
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
})

export const Closed = meta.story()

export const Open = meta.story({
  args: { defaultOpen: true },
  // An open sheet covers the page, so the docs page shows it in its own frame
  parameters: { docs: { story: { inline: false, height: "320px" } } },
})
