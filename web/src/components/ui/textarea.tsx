import * as React from "react"
import { cn } from "cn"
import { Lock } from "lucide-react"

/**
 * A text field for several lines, such as a list with one entry per line; it grows with its text.
 * Always pair it with a `Label` linked by `htmlFor` and `id`. For an invalid value, set
 * `aria-invalid` and show the error text under the field with `text-destructive`. A `readOnly` one
 * shows a faded lock at its top right, as `Input` does.
 */
function Textarea({
  className,
  readOnly,
  ...props
}: React.ComponentProps<"textarea">) {
  const textarea = (
    <textarea
      data-slot="textarea"
      readOnly={readOnly}
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground read-only:min-h-0 read-only:cursor-default read-only:resize-none read-only:border-transparent read-only:bg-muted read-only:pr-8 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:read-only:bg-muted dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
  if (!readOnly) return textarea

  return (
    <div data-slot="textarea-read-only" className="relative w-full">
      {textarea}
      <Lock
        aria-hidden
        className="pointer-events-none absolute top-3 right-2.5 size-4 text-muted-foreground"
      />
    </div>
  )
}

export { Textarea }
