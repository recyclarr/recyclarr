import type { Meta, StoryObj } from "@storybook/react-vite"

import { Separator } from "./separator"

const meta = {
  component: Separator,
  parameters: {
    docs: {
      description: {
        component:
          "A thin line between groups of content. Prefer spacing; add a line only when groups would otherwise run together.",
      },
    },
  },
} satisfies Meta<typeof Separator>

export default meta
type Story = StoryObj<typeof meta>

export const Horizontal: Story = {
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-3 text-sm">
      Instances
      <Separator {...args} />
      Settings
    </div>
  ),
}

export const Vertical: Story = {
  args: { orientation: "vertical" },
  render: (args) => (
    <div className="flex h-5 items-center gap-3 text-sm">
      Sonarr
      <Separator {...args} />
      Radarr
    </div>
  ),
}
