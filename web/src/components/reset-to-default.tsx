import { RotateCcw } from "lucide-react"

import { cn } from "cn"

import { Button } from "./ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/** The guide's value beside one the user changed. "Default" always means the guide's value. */
export function DefaultValue(props: { value: string; className?: string }) {
  return (
    <span
      className={cn(
        "text-xs font-normal text-muted-foreground",
        props.className
      )}
    >
      Default: {props.value}
    </span>
  )
}

/**
 * Gives a setting its guide value again, so guide updates reach it. It shows only for a value the
 * user changed: right after the input, or after the text above a list that resets as a whole. A
 * single checkbox needs none, since clicking it again undoes the change. `subject` names the setting
 * and `value` is what it returns to; show that value with `DefaultValue` too, since touch screens
 * have no tooltips. Leave `value` out when it is too long to show, such as a list. With `hidden` it
 * keeps its space, so nothing moves when the user changes a value. `size` is the size of the field
 * beside it; the default, `sm`, fits rows and text above a list.
 */
export function ResetToDefault(props: {
  subject: string
  value?: string
  hidden?: boolean
  size?: "default" | "sm"
  onReset: () => void
}) {
  const { subject, value = "default", size = "sm" } = props
  if (props.hidden)
    return (
      <span
        className={cn(
          "block shrink-0",
          size === "sm" ? "size-(--control-sm)" : "size-(--control)"
        )}
      />
    )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={size === "sm" ? "icon-sm" : "icon"}
          aria-label={`Reset ${subject} to ${value}`}
          onClick={props.onReset}
        >
          <RotateCcw />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Reset to {value}</TooltipContent>
    </Tooltip>
  )
}
