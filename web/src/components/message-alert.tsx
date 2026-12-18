import { Fragment } from "react"
import { Link, type LinkOptions } from "@tanstack/react-router"
import {
  CircleAlert,
  Info,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  ExternalLink,
  InlineCode,
  InlineMarkdown,
} from "@/components/ui/inline-markdown"

/**
 * One line of an alert when a plain sentence is not enough: the item it is about, when the
 * message does not name one; documentation pages about it, shown by title after the message; and
 * a link to a page in the app that tells more, such as a sync's results. The app link's accessible
 * name adds the subject, so several lines with the same label stay distinct.
 */
export type AlertLine = {
  id: string
  subject?: string
  message: string
  docs?: DocLink[]
  link?: { label: string } & LinkOptions
}

/** A documentation page outside the app: its title and address. */
export type DocLink = { title: string; url: string }

const SEVERITY = {
  error: { variant: "destructive", Icon: CircleAlert },
  warning: { variant: "default", Icon: TriangleAlert },
  info: { variant: "default", Icon: Info },
} as const

/**
 * The app's only alert: a message about a whole page, section, panel, or dialog, shown above what
 * it is about. Every alert in the app uses it, so all of them look and behave the same; when a
 * case needs something it lacks, add a parameter here rather than a new alert. Errors about one
 * form field show under that field instead.
 *
 * - `messages`: one line each, so more items add lines, not alerts. A line may use inline
 *   Markdown, as server messages do for setting names. Renders nothing when empty.
 * - `severity`: `error` (the default) when something stopped working, `warning` when something
 *   needs a look but breaks nothing, `info` for a notice that is not a problem.
 * - `onDismiss`: a Dismiss button, for a result the user can only read about, such as a failed
 *   sync or save. Leave it out for problems that stay until fixed.
 * - `onRetry`: a Try again button below the lines, for a request that failed; it is disabled and
 *   spins while `retrying`.
 */
export function MessageAlert(props: {
  title: string
  messages: (string | AlertLine)[]
  severity?: keyof typeof SEVERITY
  onDismiss?: () => void
  onRetry?: () => void
  retrying?: boolean
}) {
  if (props.messages.length === 0) return null
  const { variant, Icon } = SEVERITY[props.severity ?? "error"]
  // Plain lines are keyed by position, since two can share the same text
  const lines = props.messages.map((m, i) =>
    typeof m === "string" ? { id: `line-${i}`, message: m } : m
  )
  return (
    <Alert variant={variant}>
      <Icon />
      <AlertTitle>{props.title}</AlertTitle>
      {/* text-wrap balancing splits short errors early, so the lines wrap normally */}
      <AlertDescription className="flex flex-col items-start gap-3 text-wrap md:text-wrap">
        <ul className="flex flex-col gap-1.5">
          {lines.map((line) => (
            <li key={line.id} className="wrap-anywhere">
              {line.subject && (
                <>
                  <InlineCode>{line.subject}</InlineCode>
                  {" — "}
                </>
              )}
              <InlineMarkdown text={line.message} />
              {line.docs && line.docs.length > 0 && (
                <DocLinks docs={line.docs} />
              )}
              {line.link && <LineLink subject={line.subject} {...line.link} />}
            </li>
          ))}
        </ul>
        {props.onRetry && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={props.retrying}
            onClick={props.onRetry}
          >
            {props.retrying ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <RefreshCw />
            )}
            Try again
          </Button>
        )}
      </AlertDescription>
      {props.onDismiss && (
        <AlertAction>
          <Button
            type="button"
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

function DocLinks({ docs }: { docs: DocLink[] }) {
  return (
    <>
      {" See "}
      {docs.map((doc, i) => (
        <Fragment key={doc.url}>
          {i > 0 && ", "}
          <ExternalLink href={doc.url}>{doc.title}</ExternalLink>
        </Fragment>
      ))}
      .
    </>
  )
}

function LineLink({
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
