import type { Meta, StoryObj } from "@storybook/react-vite"
import { LoaderCircle, RefreshCw } from "lucide-react"

import { Button } from "./button"

const meta = {
  component: Button,
  parameters: {
    docs: {
      description: {
        component: [
          "Use `default` for the main action of a screen or card; keep one per area.",
          "Use `outline` or `secondary` for other actions, `ghost` for toolbar and navigation",
          "actions, `destructive` for actions that delete data, and `link` for inline navigation.",
          "Icons go before the label. While an action runs, disable the button and show a",
          "spinning `LoaderCircle` icon.",
        ].join(" "),
      },
    },
  },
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

export const WithIcon: Story = {
  args: {
    children: (
      <>
        <RefreshCw /> Sync now
      </>
    ),
  },
}

export const Running: Story = {
  args: {
    disabled: true,
    children: (
      <>
        <LoaderCircle className="animate-spin" /> Syncing
      </>
    ),
  },
}
