import * as React from "react"
import { cn } from "cn"
import { Eye, EyeOff } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/**
 * A text field for a secret such as an API key. The value shows as dots until the user presses
 * the eye button. `secretName` names the secret in the button label ("Show API key"). Pair it
 * with a `Label` like `Input`.
 */
function SecretInput({
  className,
  secretName,
  defaultShown = false,
  ...props
  // A read-only secret would show the lock over the eye button, and secrets are never read back
}: Omit<React.ComponentProps<typeof Input>, "type" | "readOnly" | "size"> & {
  secretName: string
  defaultShown?: boolean
}) {
  const [shown, setShown] = React.useState(defaultShown)
  const toggleLabel = `${shown ? "Hide" : "Show"} ${secretName}`

  return (
    <div data-slot="secret-input" className="relative">
      <Input
        type={shown ? "text" : "password"}
        autoComplete="off"
        spellCheck={false}
        className={cn("pr-11", className)}
        {...props}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute inset-y-0 right-1 my-auto any-pointer-coarse:right-0"
        aria-label={toggleLabel}
        title={toggleLabel}
        disabled={props.disabled}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  )
}

export { SecretInput }
