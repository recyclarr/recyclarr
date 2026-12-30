import type { ReactNode } from "react"

import { cn } from "cn"

import type { OutcomeCountsResponse } from "@/api/generated/recyclarr"

import { ErrorMark } from "./error-mark"
import { RowContent, ROW_INTERACTIVE, ROW_SURFACE } from "./list-row"
import { OutcomeIcon } from "./outcome-icon"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select"

/**
 * One item of a list and detail split. The list shows only its `name`, `status`, an `OutcomeIcon`
 * for its `outcomes`, and an `icon` before the name, which every item has or none. The detail pane
 * shows the name as a heading with the status, then `line` (such as counts, which say what the
 * outcome icon marks), then `content`. `action`, such as a link to the item's own page, sits at the
 * header's top right. `errors` counts the settings in the detail that have an error; the list marks
 * them, since the messages show only in the detail.
 */
export type ListDetailItem = {
  key: string
  icon?: ReactNode
  name: string
  status?: ReactNode
  outcomes?: OutcomeCountsResponse
  errors?: number
  line?: ReactNode
  action?: ReactNode
  content: ReactNode
}

/** The name and marks of an item, the same in the list, the dropdown, and the closed dropdown. */
function ItemSummary({ item }: { item: ListDetailItem }) {
  return (
    <RowContent
      icon={item.icon}
      name={item.name}
      status={
        <>
          {/* The spaces never show; they keep the words of an accessible name apart */}
          {item.status} <OutcomeIcon outcomes={item.outcomes} />{" "}
          <ErrorMark count={item.errors ?? 0} />
        </>
      }
    />
  )
}

type PickerProps = {
  label: string
  items: ListDetailItem[]
  shown: ListDetailItem
  onPick: (key: string) => void
}

/** The list beside the detail, on a wide page. */
function ItemList({ label, items, shown, onPick }: PickerProps) {
  return (
    <nav
      aria-label={label}
      className="sticky top-6 hidden w-72 shrink-0 self-start @3xl:block"
    >
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              aria-current={item === shown ? "true" : undefined}
              onClick={() => onPick(item.key)}
              className={cn(
                ROW_SURFACE,
                ROW_INTERACTIVE,
                "flex w-full items-center gap-2 p-3 text-left",
                // A selected row shows sea green and keeps it on hover (UX rules, Interaction
                // states): a sea green outline and name on the usual tint, since status badges
                // lose contrast on a green background
                item === shown &&
                  "text-primary ring-1 ring-primary ring-inset hover:bg-muted/60"
              )}
            >
              <ItemSummary item={item} />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * The same list as a dropdown above the detail, on a narrow page. The page header's line is below
 * it, so it reads as the way to move around the page and not as one of its settings.
 */
function ItemSelect({ label, items, shown, onPick }: PickerProps) {
  return (
    <div className="border-b pb-4 @3xl:hidden">
      <Select value={shown.key} onValueChange={onPick}>
        <SelectTrigger aria-label={label} className="w-full text-left">
          <SelectValue>
            <ItemSummary item={shown} />
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          position="popper"
          className="w-(--radix-select-trigger-width)"
        >
          {items.map((item) => (
            <SelectItem
              key={item.key}
              value={item.key}
              textValue={item.name}
              // Gray, since status badges lose contrast on the usual green highlight
              className="py-2.5 pl-2.5 focus:bg-muted/60 *:[span]:last:min-w-0"
            >
              <ItemSummary item={item} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function Detail({ item }: { item: ListDetailItem }) {
  const id = `detail-${item.key}`
  const nameOnly = !item.line && !item.action
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-1 flex-col gap-4"
    >
      {/* On a narrow page the dropdown above already shows the name and status */}
      <div
        className={cn(
          "flex items-start gap-4 @3xl:border-b @3xl:pb-4",
          nameOnly && "sr-only @3xl:not-sr-only"
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="sr-only flex flex-wrap items-center gap-x-3 gap-y-1 @3xl:not-sr-only">
            <h2
              id={id}
              className="font-heading text-xl font-semibold wrap-anywhere"
            >
              {item.name}
            </h2>
            {item.status}
          </div>
          {item.line}
        </div>
        {item.action && <div className="shrink-0 @3xl:pt-1">{item.action}</div>}
      </div>
      {item.content}
    </section>
  )
}

/**
 * A list and detail split, for a list whose items users read one at a time (UX rules, Lists): the
 * list on the left, labeled `label`, and the picked item's details beside it. On a narrow page the
 * list becomes a dropdown above the details, with the same names and marks, so the user moves from
 * one item to another without leaving the details; it joins the `PageHeader` above it. `picked`
 * names the item's key, matched without regard to case; the page keeps it in its address and
 * changes it through `onPick`. Until the user picks one, the first item shows. Each item's content
 * mounts fresh when it is shown, so its open sections start over. Layout follows the width of the
 * split, not the screen.
 */
export function ListDetail(props: {
  label: string
  items: ListDetailItem[]
  picked?: string
  onPick: (key: string) => void
}) {
  const { label, items, picked, onPick } = props
  const shown =
    items.find((i) => i.key.toLowerCase() === picked?.toLowerCase()) ??
    items.at(0)
  if (!shown) return null

  const picker = { label, items, shown, onPick }
  return (
    // `PageHeader` looks for the slot
    <div data-slot="list-detail" className="@container">
      <div className="flex flex-col gap-4 @3xl:flex-row @3xl:gap-8">
        <ItemList {...picker} />
        <ItemSelect {...picker} />
        <Detail key={shown.key} item={shown} />
      </div>
    </div>
  )
}
