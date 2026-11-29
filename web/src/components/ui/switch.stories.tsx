import type { Meta, StoryObj } from "@storybook/react-vite"

import { Label } from "./label"
import { Switch } from "./switch"

const meta = {
  component: Switch,
  parameters: {
    docs: {
      description: {
        component: [
          "Turns a yes/no setting on or off. Put the `Label` on the left and the switch on",
          "the right, linked by `htmlFor` and `id`.",
        ].join(" "),
      },
    },
  },
  render: (args) => (
    <div className="flex max-w-sm items-center justify-between gap-4">
      <Label htmlFor="delete">Delete custom formats not in config</Label>
      <Switch id="delete" {...args} />
    </div>
  ),
} satisfies Meta<typeof Switch>

export default meta
type Story = StoryObj<typeof meta>

export const On: Story = { args: { defaultChecked: true } }

export const Off: Story = {}

export const Disabled: Story = { args: { disabled: true } }
