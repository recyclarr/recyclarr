import { CircleAlert, X } from "lucide-react"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** One line of the alert: the item the problem is about, and what is wrong with it. */
export type Problem = { id: string; subject: string; message: string }

/**
 * One destructive alert for a group of problems of the same kind, one line per item, so more
 * items add lines, not alerts. With `onDismiss` it shows a Dismiss button; without it, the alert
 * stays until the problems are gone. Pass `onDismiss` for problems the user can only read about,
 * such as a finished sync; leave it out for problems that stay until fixed. Renders nothing when
 * there are no problems.
 */
export function ProblemListAlert(props: {
  title: string
  problems: Problem[]
  onDismiss?: () => void
}) {
  if (props.problems.length === 0) return null
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{props.title}</AlertTitle>
      {/* text-wrap balancing splits short errors early, so this list wraps normally */}
      <AlertDescription className="text-wrap md:text-wrap">
        <ul className="flex flex-col gap-1.5">
          {props.problems.map((p) => (
            <li key={p.id} className="wrap-anywhere">
              <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
                {p.subject}
              </code>
              {" — "}
              {p.message}
            </li>
          ))}
        </ul>
      </AlertDescription>
      {props.onDismiss && (
        <AlertAction>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Dismiss"
            onClick={props.onDismiss}
          >
            <X />
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}
