import { useId } from "react"

import { cn } from "cn"

import { SkipBadge } from "./skip-badge"
import { Input } from "./ui/input"
import { Label } from "./ui/label"

/**
 * A setting that no page can change yet, as the locked field it will be once one can. A setting that
 * the user can edit on some instances uses its own control with `readOnly` instead, so both look the
 * same. `skipReason` marks a value that syncs skip, as a `SkipBadge` takes it. `pattern` is the text
 * that a short name stands for, such as that of a naming format. Both share one border with the
 * field, since they are about its value and not about the setting. `hint` is a sentence under the
 * field.
 */
export function ReadOnlyField(props: {
  label: string
  value: string
  skipReason?: string
  pattern?: string
  hint?: string
}) {
  const { skipReason, pattern, hint } = props
  const id = useId()
  const describedBy = [
    skipReason && `${id}-skip`,
    pattern && `${id}-pattern`,
    hint && `${id}-hint`,
  ]
    .filter(Boolean)
    .join(" ")
  const joined = skipReason || pattern
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{props.label}</Label>
      <div className={cn(joined && "rounded-lg border")}>
        <Input
          id={id}
          readOnly
          value={props.value}
          aria-describedby={describedBy || undefined}
          className={cn(joined && "rounded-b-none")}
        />
        {skipReason && (
          <div id={`${id}-skip`} className="flex px-3 py-2">
            <SkipBadge reason={skipReason} />
          </div>
        )}
        {pattern && (
          <p
            id={`${id}-pattern`}
            className="px-3 py-2 font-mono text-xs wrap-anywhere text-muted-foreground"
          >
            {pattern}
          </p>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}
