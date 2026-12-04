import { RefreshCw, Trash2 } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip"

const meta = preview.meta({
  component: Tooltip,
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
})

export const IconButton = meta.story()

export const Open = meta.story({ args: { defaultOpen: true } })

/**
 * A disabled button ignores the pointer and keyboard, so its tooltip could never open. To explain
 * why an action is unavailable, mark the button `aria-disabled` instead of `disabled` and give it
 * no click handler: it looks dimmed, stays focusable, and shows its tooltip.
 */
export const DisabledButton = meta.story({
  args: { defaultOpen: true },
  render: (args) => (
    <TooltipProvider>
      <Tooltip {...args}>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-disabled
            aria-label="Delete sonarr-main"
          >
            <Trash2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          sonarr-main comes from a YAML file. Remove it from the file to delete
          it.
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
})
