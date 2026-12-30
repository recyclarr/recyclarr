import { expect, within } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Label } from "./label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select"

const meta = preview.meta({
  component: Select,
  decorators: [
    (Story) => (
      <div className="flex max-w-sm flex-col gap-2">
        <Story />
      </div>
    ),
  ],
  render: (args) => (
    <>
      <Label htmlFor="service">Service</Label>
      <Select {...args}>
        <SelectTrigger id="service" className="w-full">
          <SelectValue placeholder="Pick a service" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="sonarr">Sonarr</SelectItem>
          <SelectItem value="radarr">Radarr</SelectItem>
        </SelectContent>
      </Select>
    </>
  ),
})

export const Selected = meta.story({ args: { defaultValue: "sonarr" } })

export const Empty = meta.story()

export const Disabled = meta.story({
  args: { defaultValue: "radarr", disabled: true },
})

/** A choice the user can read but not make, such as the service of an instance that exists. */
export const ReadOnly = meta.story({
  args: { defaultValue: "radarr", readOnly: true },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const select = canvas.getByRole("combobox", { name: "Service" })
    await expect(select).toHaveAttribute("aria-readonly", "true")
    await userEvent.click(select)
    await userEvent.keyboard("s{ArrowDown}")
    await expect(select).toHaveTextContent("Radarr")
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole("listbox")
    ).toBeNull()
  },
})
