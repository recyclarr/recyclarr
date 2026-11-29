import type { Meta, StoryObj } from "@storybook/react-vite"
import { RefreshCw } from "lucide-react"

import { Button } from "./button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip"

const meta = {
  component: Tooltip,
  parameters: {
    docs: {
      description: {
        component: [
          "A short hint shown on hover or keyboard focus. Use it to name icon-only buttons.",
          "Never put information only in a tooltip: phones cannot hover.",
        ].join(" "),
      },
    },
  },
  render: (args) => (
    <TooltipProvider>
      <Tooltip {...args}>
        <TooltipTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Sync now">
            <RefreshCw />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Sync now</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
} satisfies Meta<typeof Tooltip>

export default meta
type Story = StoryObj<typeof meta>

export const IconButton: Story = {}

export const Open: Story = { args: { defaultOpen: true } }
