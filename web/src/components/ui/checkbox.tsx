import * as React from "react"
import { cn } from "cn"
import { Checkbox as CheckboxPrimitive } from "radix-ui"
import { CheckIcon } from "lucide-react"

/**
 * A yes/no field in a form that applies on Save. Put the checkbox on the left and its `Label` on
 * the right, linked by `htmlFor` and `id`. For a setting that applies at once, use `Switch`. A
 * `readOnly` one keeps its contrast and focus but never changes: use it where the user may read the
 * choice but not make it, and `disabled` only for a choice that has no effect right now.
 */
function Checkbox({
  className,
  readOnly,
  onClick,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root> & {
  readOnly?: boolean
}) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      aria-readonly={readOnly || undefined}
      // Radix toggles on click, also for a click on the label and the space key
      onClick={readOnly ? (e) => e.preventDefault() : onClick}
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-colors outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-input after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 any-pointer-coarse:after:-inset-y-3.5 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground group-has-[:focus-visible]/field-label:data-checked:border-primary dark:data-checked:bg-primary",
        readOnly &&
          "cursor-default bg-muted dark:bg-muted data-checked:border-input data-checked:bg-muted data-checked:text-foreground dark:data-checked:bg-muted",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        <CheckIcon />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
