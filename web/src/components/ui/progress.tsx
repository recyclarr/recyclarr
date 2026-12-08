import * as React from "react"
import { cn } from "cn"
import { Progress as ProgressPrimitive } from "radix-ui"

/**
 * Shows how far a running task has got, from 0 to 100. Put a text label next to it, and name the
 * bar with `aria-label` or `aria-labelledby`.
 */
function Progress({
  className,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn(
        "relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="size-full flex-1 translate-x-(--progress-offset) bg-primary transition-all"
        style={
          {
            "--progress-offset": `-${100 - (value || 0)}%`,
          } as React.CSSProperties
        }
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
