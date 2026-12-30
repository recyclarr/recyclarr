import type { CSSProperties } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react"

/**
 * Shows the pop-up messages sent with `toast()` from "sonner": short messages for a success, such
 * as a finished save or sync, that fade out on their own. Call `toast.success()`; `AppFrame`
 * already renders the `Toaster`, once per app. Name the item and the outcome. Failures use a
 * `MessageAlert` on the page instead. Colors come from the theme tokens, so it follows light and
 * dark mode without its own theme setting. Sonner's Alt+T shortcut to the messages is off;
 * shortcuts are designed, not inherited (UX rules).
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      hotkey={[]}
      customAriaLabel="Notifications"
      // Above the Save and Cancel buttons, which stay at the bottom of the screen
      offset={{ bottom: 80 }}
      mobileOffset={{ bottom: 80 }}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      // Important, because sonner's own gray for descriptions ignores the tokens and is stronger
      toastOptions={{
        classNames: { description: "text-muted-foreground!" },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
