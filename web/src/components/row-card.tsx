import type { ReactNode } from "react"

import { Card } from "./ui/card"

/**
 * One group of rows the user edits, on a page with several such groups (UX rules, Page layout). The
 * children are `li` elements, divided by lines; `label` names the list. A group with a name of its
 * own shows it as `title`, with `reset` right after it and `action`, such as a Remove button, at the
 * end of the header. `error` is a problem with the group as a whole. Never put a section's heading
 * in the card; it goes above.
 */
export function RowCard(props: {
  label: string
  title?: string
  reset?: ReactNode
  action?: ReactNode
  error?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="gap-0 py-0">
      {props.title && (
        <div className="border-b bg-muted/50 px-3 py-2">
          <div className="flex min-h-8 items-start gap-1">
            <h4 className="min-w-0 py-1.5 leading-snug font-semibold wrap-anywhere">
              {props.title}
            </h4>
            {props.reset}
            {props.action && (
              <span className="ml-auto shrink-0">{props.action}</span>
            )}
          </div>
          {props.error}
        </div>
      )}
      <ul aria-label={props.label} className="flex flex-col divide-y px-3">
        {props.children}
      </ul>
    </Card>
  )
}
