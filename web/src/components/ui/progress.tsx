import * as React from "react"
import { cn } from "cn"
import { Progress as ProgressPrimitive } from "radix-ui"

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
