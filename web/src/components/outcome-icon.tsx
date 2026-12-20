import { cn } from "cn"

import type { OutcomeCountsResponse } from "@/api/generated/recyclarr"
import { SEVERITIES, severityCount } from "@/lib/outcome-severity"

import { STATUS_TONES } from "./status-badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/**
 * Marks a sync, or one instance of it, that reported warnings or notes, so the user can follow
 * the mark down to the message (UX rules, Status). It goes right after the status badge, at every
 * level above the one that shows the counts as words. Warnings take the amber triangle and win
 * when both exist; notes alone take the gray info icon. Hover text and the accessible name give
 * the counts ("2 warnings, 1 note"). Renders nothing without warnings or notes; errors never show
 * here, since the status badge already says the sync was Partial or Failed.
 */
export function OutcomeIcon(props: {
  outcomes?: OutcomeCountsResponse | null
}) {
  const { warning = 0, info = 0 } = props.outcomes ?? {}
  if (warning === 0 && info === 0) return null

  const severity = warning > 0 ? "warning" : "info"
  const { icon: Icon } = SEVERITIES[severity]
  const label = [
    ...(warning > 0 ? [severityCount("warning", warning)] : []),
    ...(info > 0 ? [severityCount("info", info)] : []),
  ].join(", ")

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          className={cn(
            "flex shrink-0",
            severity === "warning"
              ? STATUS_TONES.attention.text
              : "text-muted-foreground"
          )}
        >
          <Icon aria-hidden className="size-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
