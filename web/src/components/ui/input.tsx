import * as React from "react"
import { cn } from "cn"
import { Lock } from "lucide-react"

/**
 * A one-line text field. Always pair it with a `Label` linked by `htmlFor` and `id`. For an
 * invalid value, set `aria-invalid` and show the error text under the field with
 * `text-destructive`. A `readOnly` field shows a faded lock at its right end; screen readers
 * announce read-only from the attribute itself, so the lock is hidden from them. Use it for a value
 * the user may read but not change here, and `disabled` only for a field that has no effect right
 * now. Use `size` "sm" in the rows of a table or list; the default is for a field with its label
 * above it.
 */
function Input({
  className,
  type,
  readOnly,
  size = "default",
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & {
  size?: "default" | "sm"
}) {
  const input = (
    <input
      type={type}
      readOnly={readOnly}
      data-slot="input"
      className={cn(
        size === "sm" ? "h-(--control-sm) px-2.5" : "h-(--control) px-3",
        "w-full min-w-0 rounded-lg border border-input bg-transparent py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground read-only:cursor-default read-only:border-transparent read-only:bg-muted read-only:pr-8 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:read-only:bg-muted dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
  if (!readOnly) return input

  return (
    <div data-slot="input-read-only" className="relative w-full">
      {input}
      <Lock
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

export { Input }
