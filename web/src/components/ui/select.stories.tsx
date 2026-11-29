import type { Meta, StoryObj } from "@storybook/react-vite"

import { Label } from "./label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select"

const meta = {
  component: Select,
  parameters: {
    docs: {
      description: {
        component: [
          "Picks one value from a short, fixed list. Pair it with a `Label` linked to the",
          "trigger's `id`. For yes/no settings use `Switch` instead.",
        ].join(" "),
      },
    },
  },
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
} satisfies Meta<typeof Select>

export default meta
type Story = StoryObj<typeof meta>

export const Selected: Story = { args: { defaultValue: "sonarr" } }

export const Empty: Story = {}

export const Disabled: Story = {
  args: { defaultValue: "radarr", disabled: true },
}
