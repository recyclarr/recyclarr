import type { Meta, StoryObj } from "@storybook/react-vite"
import { CircleAlert, CircleCheck } from "lucide-react"

import { Badge } from "./badge"

const meta = {
  component: Badge,
  parameters: {
    docs: {
      description: {
        component: [
          "A short status label. Use `default` for success (synced, healthy), `destructive`",
          "for failures, `secondary` for neutral states (skipped, unchanged), and `outline`",
          "for quiet labels. Add a status icon before the text for success and failure.",
        ].join(" "),
      },
    },
  },
  args: { children: "Healthy" },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "secondary",
        "destructive",
        "outline",
        "ghost",
        "link",
      ],
    },
  },
} satisfies Meta<typeof Badge>

export default meta
type Story = StoryObj<typeof meta>

export const Success: Story = {
  args: {
    children: (
      <>
        <CircleCheck /> Synced
      </>
    ),
  },
}

export const Failure: Story = {
  args: {
    variant: "destructive",
    children: (
      <>
        <CircleAlert /> Failed
      </>
    ),
  },
}

export const Neutral: Story = {
  args: { variant: "secondary", children: "Skipped" },
}

export const Quiet: Story = { args: { variant: "outline" } }
