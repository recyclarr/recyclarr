import type { Meta, StoryObj } from "@storybook/react-vite"

import { Button } from "./button"

const meta = {
  component: Button,
  args: { children: "Sync now" },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "outline",
        "secondary",
        "ghost",
        "destructive",
        "link",
      ],
    },
    size: { control: "select", options: ["default", "xs", "sm", "lg"] },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Outline: Story = { args: { variant: "outline" } }

export const Secondary: Story = { args: { variant: "secondary" } }

export const Ghost: Story = { args: { variant: "ghost" } }

export const Destructive: Story = {
  args: { variant: "destructive", children: "Delete instance" },
}

export const Link: Story = { args: { variant: "link" } }

export const Disabled: Story = { args: { disabled: true } }
