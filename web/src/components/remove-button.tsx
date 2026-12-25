import type { ComponentProps } from "react"
import { Trash2 } from "lucide-react"

import { Button } from "./ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/**
 * Deletes or removes the item of one row, as an icon at the row's end. `label` names the action and
 * the item, such as "Delete Kids 720p", and shows on hover.
 */
export function RemoveButton({
  label,
  ...button
}: { label: string } & Pick<
  ComponentProps<"button">,
  "onClick" | "aria-invalid" | "aria-describedby"
>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          {...button}
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 any-pointer-coarse:size-11"
          aria-label={label}
        >
          <Trash2 />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
