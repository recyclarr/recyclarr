import * as React from "react"
import { cn } from "cn"
import { Separator as SeparatorPrimitive } from "radix-ui"

/**
 * A thin line between groups of content. Prefer spacing; add a line only when groups would
 * otherwise run together. A horizontal line can carry a short `label` in its middle, such as "or"
 * between two alternative ways to do the same thing.
 */
function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  label,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root> & { label?: string }) {
  if (label) {
    return (
      <div
        data-slot="separator"
        className={cn(
          "flex items-center gap-3 text-xs text-muted-foreground",
          className
        )}
      >
        <SeparatorPrimitive.Root className="h-px flex-1 bg-border" />
        {label}
        <SeparatorPrimitive.Root className="h-px flex-1 bg-border" />
      </div>
    )
  }

  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch",
        className
      )}
      {...props}
    />
  )
}

export { Separator }
