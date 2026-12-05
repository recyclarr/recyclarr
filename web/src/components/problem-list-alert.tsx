import { Link, type LinkOptions } from "@tanstack/react-router"
import { CircleAlert, TriangleAlert, X } from "lucide-react"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { InlineCode, InlineMarkdown } from "@/components/ui/inline-markdown"

/**
 * One line of the alert: what is wrong, and the item it is about when the message does not name
 * one. The message may use inline Markdown, as server messages do for setting names. `link` ends
 * the line with a link to a page that tells more, such as a sync's results; its accessible name
 * adds the subject, so several lines with the same label stay distinct.
 */
export type Problem = {
  id: string
  subject?: string
  message: string
  link?: { label: string } & LinkOptions
}

/**
 * One alert for a group of problems of the same kind, one line per item, so more items add
 * lines, not alerts. `severity` is `error` (the default, a destructive alert) for problems that
 * stop something from working, or `warning` (a neutral alert) for problems that need a look but
 * break nothing. With `onDismiss` it shows a Dismiss button; without it, the alert stays until
 * the problems are gone. Pass `onDismiss` for problems the user can only read about, such as a
 * finished sync; leave it out for problems that stay until fixed. Renders nothing when there are
 * no problems.
 */
export function ProblemListAlert(props: {
  title: string
  problems: Problem[]
  severity?: "error" | "warning"
  onDismiss?: () => void
}) {
  if (props.problems.length === 0) return null
  const warning = props.severity === "warning"
  return (
    <Alert variant={warning ? "default" : "destructive"}>
      {warning ? <TriangleAlert /> : <CircleAlert />}
      <AlertTitle>{props.title}</AlertTitle>
      {/* text-wrap balancing splits short errors early, so this list wraps normally */}
      <AlertDescription className="text-wrap md:text-wrap">
        <ul className="flex flex-col gap-1.5">
          {props.problems.map((p) => (
            <li key={p.id} className="wrap-anywhere">
              {p.subject && (
                <>
                  <InlineCode>{p.subject}</InlineCode>
                  {" — "}
                </>
              )}
              <InlineMarkdown text={p.message} />
              {p.link && <ProblemLink subject={p.subject} {...p.link} />}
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

function ProblemLink({
  subject,
  label,
  ...options
}: { subject?: string; label: string } & LinkOptions) {
  return (
    <>
      {" "}
      <Link {...options} aria-label={subject && `${label} for ${subject}`}>
        {label}
      </Link>
    </>
  )
}
