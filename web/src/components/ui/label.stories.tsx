import type { Meta, StoryObj } from "@storybook/react-vite"

import { Input } from "./input"
import { Label } from "./label"

const meta = {
  component: Label,
  parameters: {
    docs: {
      description: {
        component: [
          "The visible name of a form field. Every field has one, linked with `htmlFor` to the",
          "field's `id` so that clicking the label focuses the field. Placeholders never replace",
          "a label.",
        ].join(" "),
      },
    },
  },
  args: { children: "Name", htmlFor: "label-name" },
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-2">
      <Label {...args} />
      <Input id="label-name" defaultValue="sonarr-main" />
    </div>
  ),
} satisfies Meta<typeof Label>

export default meta
type Story = StoryObj<typeof meta>

export const WithField: Story = {}
