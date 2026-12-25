import { RotateCcw } from "lucide-react"

import { cn } from "cn"

import { Button } from "./ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/**
 * Gives a setting its guide value again, so guide updates reach it. It shows only for a value the
 * user changed, which also marks that value as the user's own: right after the input, or after the
 * text above a list that resets as a whole. A single checkbox needs none, since clicking it again
 * undoes the change. `subject` names the setting. With `hidden` it keeps its space, so nothing moves when
 * the user changes a value.
 */
export function ResetToGuide(props: {
  subject: string
  hidden?: boolean
  onReset: () => void
}) {
  const label = `Reset to guide: ${props.subject}`
  // 44 pixels on touch screens (UX rules, Links and buttons)
  const size = "size-8 shrink-0 any-pointer-coarse:size-11"
  if (props.hidden) return <span className={cn("block", size)} />
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={size}
          aria-label={label}
          onClick={props.onReset}
        >
          <RotateCcw />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
