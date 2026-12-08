import * as React from "react"
import { cn } from "cn"

/**
 * Joins `Badge` children into one pill with a thin line between them, for a set of counts that
 * reads as one summary, such as problems by severity. The pill never wraps in the middle. Each
 * child keeps its own variant, icon, label, and tooltip. Render only badges, and only when there
 * is at least one.
 */
function BadgeGroup({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="badge-group"
      className={cn(
        // Only inner corners square off; clipping instead would cut outlined badges' borders.
        // Neighbors share one line, so outlined badges never show a double border.
        "inline-flex w-fit shrink-0",
        "*:not-first:rounded-l-none *:not-first:border-l-0",
        "*:not-last:rounded-r-none *:not-last:border-r-border",
        className
      )}
      {...props}
    />
  )
}

export { BadgeGroup }
