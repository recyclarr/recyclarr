import { expect, screen, waitFor } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import { Checkbox } from "./checkbox"
import { Label } from "./label"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

const meta = preview.meta({
  component: Popover,
  parameters: { docs: { story: { inline: false, height: "200px" } } },
  render: (args) => (
    <Popover {...args}>
      <PopoverTrigger asChild>
        <Button variant="outline">Options</Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Options" className="w-48">
        <div className="flex items-center gap-2">
          <Checkbox id="enabled" />
          <Label htmlFor="enabled">Enabled</Label>
        </div>
      </PopoverContent>
    </Popover>
  ),
})

export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Options" }))
    const box = await screen.findByRole("checkbox", { name: "Enabled" })
    await waitFor(() => expect(box).toBeVisible())
  },
})
