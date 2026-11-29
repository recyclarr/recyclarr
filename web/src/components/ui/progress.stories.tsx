import type { Meta, StoryObj } from "@storybook/react-vite"

import { Progress } from "./progress"

const meta = {
  component: Progress,
  parameters: {
    docs: {
      description: {
        component:
          "Shows how far a running task has got, from 0 to 100. Put a text label next to it.",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  argTypes: { value: { control: { type: "range", min: 0, max: 100 } } },
} satisfies Meta<typeof Progress>

export default meta
type Story = StoryObj<typeof meta>

export const Partial: Story = { args: { value: 40 } }

export const Complete: Story = { args: { value: 100 } }
