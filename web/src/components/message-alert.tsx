import { Fragment, useState } from "react"
import { Link, type LinkOptions } from "@tanstack/react-router"
import { LoaderCircle, PanelRightOpen, RefreshCw, X } from "lucide-react"

import { cn } from "cn"

import type { OutcomeSeverity } from "@/api/generated/recyclarr"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ExternalLink, InlineMarkdown } from "@/components/ui/inline-markdown"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { SEVERITIES } from "@/lib/outcome-severity"

import { SidePanel } from "./side-panel"

/**
 * One line of an alert when a plain sentence is not enough: the item it is about, when the
 * message does not name one; documentation pages about it, shown by title after the message; a
 * link to a page in the app that tells more, such as a sync's results; and, for a line that stands
 * for many items, the list of them. The app link's accessible name adds the subject, so several
 * lines with the same label stay distinct.
 */
export type AlertLine = {
  id: string
  subject?: string
  message: string
  docs?: DocLink[]
  link?: { label: string } & LinkOptions
  list?: AlertList
}

/** The items one line stands for, as a table that its Show list button opens in a side panel. */
export type AlertList = {
  title: string
  /** Shown under the title, such as the instance the items belong to. */
  description: string
  /** `hideOnPhone` hides a column below 640 pixels, so the table fits without scrolling. */
  columns: { heading: string; numeric?: boolean; hideOnPhone?: boolean }[]
  rows: { key: string; cells: (string | number)[] }[]
}

/** A documentation page outside the app: its title and address. */
export type DocLink = { title: string; url: string }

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
 * - `onRetry`: a Try again button at the top right, or under the lines when the alert is narrow,
 *   for a request that failed; it is disabled and spins while `retrying`.
 * - `headingLevel`: for an alert that is part of what the user opened the page to read, such as a
 *   sync's problems. Its title becomes a heading, and screen readers do not announce the alert when
 *   it appears. Leave it out for news, such as a failed save.
 * - `standing`: for a lasting fact about the page, such as that it is read-only. Screen readers do
 *   not announce it as news.
 */
export function MessageAlert(props: {
  title: string
  messages: (string | AlertLine)[]
  severity?: OutcomeSeverity
  onDismiss?: () => void
  onRetry?: () => void
  retrying?: boolean
  headingLevel?: 3 | 4
  standing?: boolean
}) {
  if (props.messages.length === 0) return null
  const { icon: Icon, box, title } = SEVERITIES[props.severity ?? "error"]
  const Title = props.headingLevel
    ? (`h${props.headingLevel}` as const)
    : "span"
  // Plain lines are keyed by position, since two can share the same text
  const lines = props.messages.map((m, i) =>
    typeof m === "string" ? { id: `line-${i}`, message: m } : m
  )
  return (
    <Alert
      className={cn(box, title)}
      {...(props.headingLevel && { role: undefined })}
      {...(props.standing && { role: "note" })}
    >
      <Icon aria-hidden />
      {/* Spans the same two rows as the icon; its width decides where the buttons go */}
      <div className="@container row-span-2">
        <div className="flex flex-col gap-3 @sm:flex-row @sm:gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <AlertTitle>
              <Title>{props.title}</Title>
            </AlertTitle>
            {/* text-wrap balancing splits short errors early, so the lines wrap normally */}
            <AlertDescription className="text-wrap md:text-wrap">
              <ul className="flex flex-col gap-1.5">
                {lines.map((line) => (
                  <li
                    key={line.id}
                    className={cn(
                      line.list &&
                        "flex flex-col items-start gap-1.5 not-last:mb-1.5 @sm:flex-row @sm:items-baseline @sm:gap-4 @sm:not-last:mb-0"
                    )}
                  >
                    <div className="min-w-0 flex-1 wrap-anywhere">
                      {line.subject && (
                        <>
                          <span className="font-medium text-foreground">
                            {line.subject}:
                          </span>{" "}
                        </>
                      )}
                      <InlineMarkdown text={line.message} />
                      {line.docs && line.docs.length > 0 && (
                        <DocLinks docs={line.docs} />
                      )}
                      {line.link && (
                        <LineLink subject={line.subject} {...line.link} />
                      )}
                    </div>
                    {line.list && <ShowList list={line.list} />}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </div>
          {props.onRetry && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 self-start text-foreground"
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
        </div>
      </div>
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

/**
 * The Show list button of a line, and the side panel with the table it opens. It sits to the right
 * of the text, or under it when the alert is narrow.
 */
function ShowList({ list }: { list: AlertList }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="shrink-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-foreground"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <PanelRightOpen aria-hidden />
        Show list
      </Button>
      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title={list.title}
        description={list.description}
      >
        <ListTable list={list} />
      </SidePanel>
    </div>
  )
}

function ListTable({ list }: { list: AlertList }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {list.columns.map((c) => (
            <TableHead
              key={c.heading}
              className={cn(
                c.numeric && "text-right",
                c.hideOnPhone && "hidden sm:table-cell"
              )}
            >
              {c.heading}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.rows.map((row) => (
          <TableRow key={row.key}>
            {row.cells.map((cell, i) => {
              const column = list.columns[i]
              return (
                <TableCell
                  key={column?.heading ?? i}
                  className={cn(
                    column?.numeric && "text-right tabular-nums",
                    column?.hideOnPhone &&
                      "hidden font-mono text-xs text-muted-foreground sm:table-cell",
                    i === 0 && "whitespace-normal"
                  )}
                >
                  {cell}
                </TableCell>
              )
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
