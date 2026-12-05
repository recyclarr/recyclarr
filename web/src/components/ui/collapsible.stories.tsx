import { ChevronRight } from "lucide-react"
import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./collapsible"

const meta = preview.meta({
  component: Collapsible,
  render: (args) => (
    <Collapsible {...args} className="flex max-w-sm flex-col gap-2">
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="group justify-start">
          <ChevronRight className="transition-transform group-data-[state=open]:rotate-90" />
          Quality Profiles
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="rounded-lg bg-muted/40 p-3 text-sm">
        HD Bluray + WEB: 14 scores, minimum score
      </CollapsibleContent>
    </Collapsible>
  ),
})

export const Closed = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Quality Profiles" })
    ).toHaveAttribute("aria-expanded", "false")
    await expect(canvas.queryByText(/14 scores/)).toBeNull()
  },
})

export const Open = meta.story({
  args: { defaultOpen: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/14 scores/)).toBeVisible()
  },
})
