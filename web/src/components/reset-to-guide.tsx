import { RotateCcw } from "lucide-react"

import { cn } from "cn"

import { Button } from "./ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/**
 * Gives a setting its guide value again, so guide updates reach it. It shows only beside a value
 * the user changed, which also marks that value as the user's own. `subject` names the setting.
 * `compact` shows the icon alone, for table rows; with `hidden`, a compact one keeps its space so
 * the row does not move when the user changes a value.
 */
export function ResetToGuide(props: {
  subject: string
  compact?: boolean
  hidden?: boolean
  onReset: () => void
}) {
  const label = `Reset to guide: ${props.subject}`
  // 44 pixels on touch screens (UX rules, Links and buttons)
  const size = "size-8 any-pointer-coarse:size-11"
  if (props.hidden) {
    return props.compact ? <span className={cn("block", size)} /> : null
  }
  if (!props.compact) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={label}
        onClick={props.onReset}
      >
        <RotateCcw /> Reset to guide
      </Button>
    )
  }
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
      <TooltipContent>Reset to guide</TooltipContent>
    </Tooltip>
  )
}
