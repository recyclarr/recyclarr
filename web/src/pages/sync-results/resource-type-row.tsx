import type { ReactNode } from "react"
import { ChevronRight, type LucideIcon } from "lucide-react"

import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { BadgeGroup } from "@/components/ui/badge-group"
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
  type ResultProblem,
} from "./sync-results-model"

/** Whether the row has anything to list when opened. */
export const canOpen = (r: ResourceTypeView) =>
  r.problems.length > 0 || r.changes.length > 0

type ChipCount = {
  key: string
  count: number
  icon: LucideIcon
  text: string
  variant: "destructive" | "warning" | "secondary" | "outline"
}

/**
 * Counts with their symbols, joined into one group; counts of zero are left out, and so is the
 * group when all are. The tooltip names each count on hover; the opened row spells the same
 * counts out in its headings, so phones, which cannot hover, lose nothing.
 */
function Chips(props: { counts: ChipCount[] }) {
  const shown = props.counts.filter((c) => c.count > 0)
  if (shown.length === 0) return null
  return (
    <BadgeGroup>
      {shown.map(({ key, count, icon: Icon, text, variant }) => (
        <Tooltip key={key}>
          <TooltipTrigger asChild>
            <Badge variant={variant} aria-label={text}>
              <Icon /> {count}
            </Badge>
          </TooltipTrigger>
          <TooltipContent>{text}</TooltipContent>
        </Tooltip>
      ))}
    </BadgeGroup>
  )
}

/** The counts of `problems` by severity, errors first; nothing without problems. */
export function ProblemChips(props: { problems: ResultProblem[] }) {
  const counts = SEVERITY_ORDER.map((s) => {
    const { icon, chip, one, many } = SEVERITIES[s]
    const count = props.problems.filter((p) => p.severity === s).length
    return {
      key: s,
      count,
      icon,
      text: counted(count, one, many),
      variant: chip,
    }
  })
  return <Chips counts={counts} />
}

function ChangeChips(props: {
  resourceType: ResourceTypeView
  preview: boolean
}) {
  const counts = CHANGE_ACTIONS.map((a) => {
    const count = props.resourceType.changes.filter(
      (c) => c.action === a
    ).length
    return {
      key: a,
      count,
      icon: ACTION_ICONS[a],
      text: actionCount(a, count, props.preview),
      variant: "outline" as const,
    }
  })
  return <Chips counts={counts} />
}

/**
 * The Changes text for a row with no chips. A skipped row names the resource type whose failure
 * stopped it, the one thing its badge cannot say.
 */
function quietText(r: ResourceTypeView) {
  if (r.kind === "skipped") {
    return r.skippedBecause && `${r.skippedBecause} did not sync`
  }
  return r.kind === "failed" ? "Nothing synced" : "No changes"
}

/**
 * Fixed column widths line up every row across all instance cards, under `ColumnHeadings`.
 * In a list narrower than `@2xl` (inside `ROWS`), the name takes its own line, then the result
 * and chips share one line in column order, like the instance bar.
 */
function RowCells(props: { resourceType: ResourceTypeView; preview: boolean }) {
  const r = props.resourceType
  const quiet = quietText(r)
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5 @2xl:flex-row @2xl:items-center @2xl:gap-0">
      <span className="font-medium @2xl:w-44 @2xl:shrink-0">{r.title}</span>
      <span className="flex flex-wrap items-center gap-1 @2xl:contents">
        <span className="@2xl:w-32 @2xl:shrink-0">
          <SyncResultBadge kind={r.kind} />
        </span>
        {canOpen(r) ? (
          <>
            <span className="contents @2xl:flex @2xl:w-36 @2xl:shrink-0">
              <ProblemChips problems={r.problems} />
            </span>
            <ChangeChips resourceType={r} preview={props.preview} />
          </>
        ) : (
          quiet && (
            // An empty Problems cell keeps the text under the Changes heading
            <span className="ml-1 text-muted-foreground @2xl:ml-0 @2xl:flex">
              <span className="hidden @2xl:block @2xl:w-36 @2xl:shrink-0" />
              {quiet}
            </span>
          )
        )}
      </span>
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
 * The class of the element that holds the column headings and rows, and of the card around
 * them: the rows and the instance bar switch layout together by its width, not the screen's, so
 * the sidebar or a narrow card cannot clip them.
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
              {r.unchanged} unchanged
            </span>
          )}
        </CollapsibleContent>
      </li>
    </Collapsible>
  )
}
