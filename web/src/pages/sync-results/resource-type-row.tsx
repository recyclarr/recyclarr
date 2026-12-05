import type { ReactNode } from "react"
import { ChevronRight, type LucideIcon } from "lucide-react"

import { cn } from "cn"

import type { OutcomeSeverity } from "@/api/generated/recyclarr"
import { Badge } from "@/components/ui/badge"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { ACTION_ICONS, ChangeGroups } from "./change-groups"
import { ProblemBoxes, SEVERITIES, SEVERITY_ORDER } from "./problem-boxes"
import { SyncResultBadge } from "./sync-result-badge"
import {
  actionCount,
  CHANGE_ACTIONS,
  counted,
  type ResourceTypeView,
} from "./sync-results-model"

/** Whether the row has anything to list when opened. */
export const canOpen = (r: ResourceTypeView) =>
  r.problems.length > 0 || r.changes.length > 0

/**
 * A count with its symbol. The tooltip names it on hover; the opened row spells the same counts
 * out in its headings, so phones, which cannot hover, lose nothing.
 */
function Chip(props: {
  count: number
  icon: LucideIcon
  text: string
  variant: "destructive" | "warning" | "secondary" | "outline"
}) {
  if (props.count === 0) return null
  const Icon = props.icon
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant={props.variant} aria-label={props.text}>
          <Icon /> {props.count}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{props.text}</TooltipContent>
    </Tooltip>
  )
}

const ofSeverity = (r: ResourceTypeView, s: OutcomeSeverity) =>
  r.problems.filter((p) => p.severity === s).length

function ProblemChips(props: { resourceType: ResourceTypeView }) {
  return SEVERITY_ORDER.map((s) => {
    const { icon, chip, one, many } = SEVERITIES[s]
    const count = ofSeverity(props.resourceType, s)
    return (
      <Chip
        key={s}
        count={count}
        icon={icon}
        text={counted(count, one, many)}
        variant={chip}
      />
    )
  })
}

function ChangeChips(props: {
  resourceType: ResourceTypeView
  preview: boolean
}) {
  return CHANGE_ACTIONS.map((a) => {
    const count = props.resourceType.changes.filter(
      (c) => c.action === a
    ).length
    return (
      <Chip
        key={a}
        count={count}
        icon={ACTION_ICONS[a]}
        text={actionCount(a, count, props.preview)}
        variant="outline"
      />
    )
  })
}

/** The Changes text for a row with no chips; a skipped row has none, its badge says enough. */
function quietText(r: ResourceTypeView) {
  if (r.kind === "skipped") return undefined
  return r.kind === "failed" ? "Nothing synced" : "No changes"
}

/**
 * Fixed column widths line up every row across all instance cards, under `ColumnHeadings`.
 * In a list narrower than `@2xl` (inside `ROWS`), a row wraps into name and result, then chips.
 */
function RowCells(props: { resourceType: ResourceTypeView; preview: boolean }) {
  const r = props.resourceType
  const quiet = quietText(r)
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5 @2xl:flex-row @2xl:items-center @2xl:gap-0">
      <span className="flex items-center justify-between gap-2 @2xl:contents">
        <span className="font-medium @2xl:w-44 @2xl:shrink-0">{r.title}</span>
        <span className="@2xl:w-32 @2xl:shrink-0">
          <SyncResultBadge kind={r.kind} />
        </span>
      </span>
      {canOpen(r) ? (
        <span className="flex flex-wrap items-center gap-1 @2xl:contents">
          <span className="flex flex-wrap gap-1 @2xl:w-36 @2xl:shrink-0">
            <ProblemChips resourceType={r} />
          </span>
          <span className="flex flex-wrap gap-1">
            <ChangeChips resourceType={r} preview={props.preview} />
          </span>
        </span>
      ) : (
        quiet && (
          // An empty Problems cell keeps the text under the Changes heading
          <span className="text-muted-foreground @2xl:flex">
            <span className="hidden @2xl:block @2xl:w-36 @2xl:shrink-0" />
            {quiet}
          </span>
        )
      )}
    </span>
  )
}

/**
 * The column headings for a card's rows, shown when the rows sit in columns, and `action` on the
 * right at every width, so phones keep it. Without an action, narrow cards leave out the whole
 * strip, which would otherwise be empty space.
 */
export function ColumnHeadings(props: { action?: ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-h-7 items-center gap-2 px-2 pb-2 text-xs text-muted-foreground",
        !props.action && "hidden @2xl:flex"
      )}
    >
      {/* Same spacing as a row: the chevron, one gap, then gapless fixed-width columns */}
      <span aria-hidden className="hidden size-4 shrink-0 @2xl:block" />
      <span aria-hidden className="hidden flex-1 @2xl:flex">
        <span className="w-44 shrink-0">Resource type</span>
        <span className="w-32 shrink-0">Result</span>
        <span className="w-36 shrink-0">Problems</span>
        <span>Changes</span>
      </span>
      <span className="ml-auto">{props.action}</span>
    </div>
  )
}

/**
 * The class of the element that holds the column headings and rows: the rows switch to columns
 * by its width, not the screen's, so the sidebar or a narrow card cannot clip them.
 */
export const ROWS = "@container"

const ROW =
  "flex w-full items-start gap-2 rounded-md px-2 py-3 text-left @2xl:items-center"

/**
 * One resource type of one instance: its result, problem counts, and change counts. A row with
 * problems or changes opens in place to list them, problems first; `open` and `onOpenChange`
 * let the page close it from a Collapse all button. `preview` words changes as what the sync
 * would do. Render inside a list.
 */
export function ResourceTypeRow(props: {
  resourceType: ResourceTypeView
  preview: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { resourceType: r, open, preview } = props
  if (!canOpen(r)) {
    return (
      <li className={ROW}>
        <span className="size-4 shrink-0" />
        <RowCells resourceType={r} preview={preview} />
      </li>
    )
  }
  return (
    <Collapsible open={open} onOpenChange={props.onOpenChange} asChild>
      <li>
        <h3>
          <CollapsibleTrigger
            className={cn(
              ROW,
              "hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            )}
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform @2xl:mt-0",
                open && "rotate-90"
              )}
            />
            <RowCells resourceType={r} preview={preview} />
          </CollapsibleTrigger>
        </h3>
        <CollapsibleContent className="mb-3 flex flex-col gap-4 rounded-lg bg-muted/40 p-3 @2xl:ml-8 @2xl:p-4">
          <ProblemBoxes problems={r.problems} level={4} />
          <ChangeGroups title={r.title} changes={r.changes} preview={preview} />
          {r.unchanged > 0 && (
            <span className="text-muted-foreground">
              {counted(r.unchanged, "item", "items")} already matched and did
              not change.
            </span>
          )}
        </CollapsibleContent>
      </li>
    </Collapsible>
  )
}
