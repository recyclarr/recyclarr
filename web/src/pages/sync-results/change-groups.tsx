import { useState } from "react"
import { Minus, Pencil, Plus, type LucideIcon } from "lucide-react"

import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import {
  actionLabel,
  CHANGE_ACTIONS,
  counted,
  type Change,
  type ChangeAction,
} from "./sync-results-model"

export const ACTION_ICONS: Record<ChangeAction, LucideIcon> = {
  created: Plus,
  updated: Pencil,
  deleted: Minus,
}

/**
 * A group's list splits into another column after this many lines, up to `MAX_COLUMNS`; past
 * that, the columns grow taller together. Every group uses the same numbers today; a group whose
 * items need the full width (such as old and new values) can later take its own.
 */
const LINES_PER_COLUMN = 8
const MAX_COLUMNS = 3

/** Narrow lists show fewer columns than the item count asks for, down to one on a phone. */
const COLUMN_CLASSES: Record<number, string> = {
  1: "",
  2: "@sm:columns-2",
  3: "@sm:columns-2 @2xl:columns-3",
}

/**
 * A long list shows its first lines; a longer one also gets a filter box. The first view holds
 * this many lines at the column count the items ask for, so a list that the width narrows to
 * fewer columns shows more lines before Show more (36 on a phone). Measure the list's width if
 * that proves too long.
 */
const FIRST_LINES = 12
const FILTER_FROM = 24

const columnsFor = (count: number) =>
  Math.min(MAX_COLUMNS, Math.ceil(count / LINES_PER_COLUMN))

/** One changed item: its name, and what changed inside it when known. */
function ItemRow(props: { change: Change }) {
  const { change } = props
  return (
    // Each item is its own container, so its detail moves under the name in a narrow column
    <li className="@container break-inside-avoid border-t px-3 py-2">
      <div className="flex min-w-0 flex-col gap-0.5 wrap-anywhere @sm:flex-row @sm:items-baseline @sm:justify-between @sm:gap-4">
        <span>{change.name}</span>
        {change.detail && (
          <span className="text-muted-foreground @sm:text-right">
            {change.detail}
          </span>
        )}
      </div>
    </li>
  )
}

/**
 * The action and its count in a label column beside a bordered list of its items. In a narrow
 * panel (inside `ChangeGroups`' container) the label sits above the list, leaving the list room
 * for columns.
 */
function ActionGroup(props: {
  action: ChangeAction
  changes: Change[]
  preview: boolean
}) {
  const [all, setAll] = useState(false)
  if (props.changes.length === 0) return null
  const columns = columnsFor(props.changes.length)
  const shown = all
    ? props.changes
    : props.changes.slice(0, FIRST_LINES * columns)
  const hidden = props.changes.length - shown.length
  const label = actionLabel(props.action, props.preview)
  const Icon = ACTION_ICONS[props.action]
  return (
    <section className="flex flex-col gap-2 @xl:flex-row @xl:gap-6">
      <h4 className="flex shrink-0 items-center gap-2 @xl:w-32 @xl:flex-col @xl:items-start @xl:gap-1 @xl:pt-2">
        <span className="flex items-center gap-2 font-medium">
          <Icon aria-hidden className="size-4 text-muted-foreground" />
          {label}
        </span>
        <span className="text-muted-foreground tabular-nums @xl:pl-6">
          {counted(props.changes.length, "item", "items")}
        </span>
      </h4>
      <div className="@container flex min-w-0 flex-1 flex-col gap-2">
        {/* Every item has a top line; shifting the list up hides the lines at each column's
            top under the box's own border */}
        <div className="overflow-hidden rounded-lg border bg-background">
          <ul className={cn("-mt-px gap-x-6", COLUMN_CLASSES[columns])}>
            {shown.map((c) => (
              <ItemRow key={c.name} change={c} />
            ))}
          </ul>
        </div>
        {hidden > 0 && (
          <Button
            variant="link"
            size="sm"
            className="h-auto self-start p-0"
            aria-label={`Show ${hidden} more: ${label}`}
            onClick={() => setAll(true)}
          >
            Show {hidden} more
          </Button>
        )}
      </div>
    </section>
  )
}

/**
 * The changed items of one resource type, grouped as created, updated, and deleted. A long group
 * flows down into up to three columns, read top to bottom, then left to right; each item stays one
 * entry, so a group can later go back to one full-width column for old and new values. Each group
 * shows its first 12 lines and a Show more button; 24 or more items add a filter box. `preview`
 * words the groups as what the sync would do.
 */
export function ChangeGroups(props: {
  title: string
  changes: Change[]
  preview: boolean
}) {
  const [filter, setFilter] = useState("")
  const needle = filter.trim().toLowerCase()
  const changes = needle
    ? props.changes.filter((c) => c.name.toLowerCase().includes(needle))
    : props.changes
  if (props.changes.length === 0) return null
  return (
    <div className="@container flex flex-col gap-4">
      {props.changes.length >= FILTER_FROM && (
        <Input
          aria-label={`Filter ${props.title} by name`}
          placeholder="Filter by name"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="@sm:max-w-xs"
        />
      )}
      {/* A new filter starts each group at its first items again */}
      <div key={needle} className="flex flex-col gap-4">
        {CHANGE_ACTIONS.map((a) => (
          <ActionGroup
            key={a}
            action={a}
            changes={changes.filter((c) => c.action === a)}
            preview={props.preview}
          />
        ))}
      </div>
      {needle && changes.length === 0 && (
        <span className="text-muted-foreground">No changed items match.</span>
      )}
    </div>
  )
}
