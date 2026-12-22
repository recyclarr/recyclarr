import type { ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "cn"

import type { OutcomeCountsResponse } from "@/api/generated/recyclarr"

import { ErrorMark } from "./error-mark"
import { RowContent, ROW_INTERACTIVE, ROW_SURFACE } from "./list-row"
import { OutcomeIcon } from "./outcome-icon"
import { Button } from "./ui/button"

/**
 * One item of a list and detail split. The list shows only its `name`, `status`, and an
 * `OutcomeIcon` for its `outcomes`. The detail pane shows the name as a heading with the status,
 * then `line` (such as counts, which say what the icon marks), then `content`. `action`, such as a
 * link to the item's own page, keeps a fixed place: the header's top right on a wide page, the
 * back button's line on a narrow one. `errors` counts the settings in the detail that have an error;
 * the list marks them, since the messages show only in the detail.
 */
export type ListDetailItem = {
  key: string
  name: string
  status?: ReactNode
  outcomes?: OutcomeCountsResponse
  errors?: number
  line?: ReactNode
  action?: ReactNode
  content: ReactNode
}

/**
 * `wide` marks the item a wide page shows before the user picks one; a narrow page shows the list
 * then, with nothing selected.
 */
type Selection = "picked" | "wide" | false

function ItemButton(props: {
  item: ListDetailItem
  selected: Selection
  onSelect: () => void
}) {
  const { item, selected } = props
  return (
    <li>
      <button
        type="button"
        aria-current={selected === "picked" ? "true" : undefined}
        onClick={props.onSelect}
        className={cn(
          ROW_SURFACE,
          ROW_INTERACTIVE,
          "flex w-full items-center gap-2 p-3 text-left",
          // A selected row shows sea green and keeps it on hover (UX rules, Interaction states):
          // a sea green outline and name on the usual tint, since status badges lose contrast
          // on a green background
          selected === "picked" &&
            "text-primary ring-1 ring-primary ring-inset hover:bg-muted/60",
          selected === "wide" &&
            "@3xl:text-primary @3xl:ring-1 @3xl:ring-primary @3xl:ring-inset @3xl:hover:bg-muted/60"
        )}
      >
        <RowContent
          name={item.name}
          status={
            <>
              {item.status}
              <OutcomeIcon outcomes={item.outcomes} />
              <ErrorMark count={item.errors ?? 0} />
            </>
          }
        />
        {/* A narrow page opens a separate view; a wide one shows the detail beside the list */}
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground @3xl:hidden"
        />
      </button>
    </li>
  )
}

function Detail(props: {
  item: ListDetailItem
  backLabel: string
  onBack: () => void
}) {
  const { item } = props
  const id = `detail-${item.key}`
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-4 @3xl:hidden">
        <Button
          // The split can sit inside a form
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2"
          onClick={props.onBack}
        >
          <ChevronLeft /> {props.backLabel}
        </Button>
        {item.action}
      </div>
      <div className="flex items-start gap-4 border-b pb-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
        {item.action && (
          <div className="hidden shrink-0 pt-1 @3xl:block">{item.action}</div>
        )}
      </div>
      {item.content}
    </section>
  )
}

/**
 * A list and detail split, for a list whose items users read one at a time (UX rules, Lists): the
 * list on the left, labeled `label`, and the picked item's details beside it. On a narrow page one
 * pane shows at a time: the list, then the picked item with a `backLabel` button back to the
 * list. `picked` names the item's key, matched without regard to case; the page keeps it in its
 * address and changes it through `onPick`, which gets no key when the user goes back to the list.
 * Until the user picks one, a wide page shows the first item. Each item's content mounts fresh
 * when it is shown, so its open sections start over. Layout follows the width of the split, not
 * the screen.
 */
export function ListDetail(props: {
  label: string
  backLabel: string
  items: ListDetailItem[]
  picked?: string
  onPick: (key?: string) => void
}) {
  const pickedItem = props.items.find(
    (i) => i.key.toLowerCase() === props.picked?.toLowerCase()
  )
  const shown = pickedItem ?? props.items.at(0)
  if (!shown) return null

  const selection = (item: ListDetailItem): Selection => {
    if (item !== shown) return false
    return pickedItem ? "picked" : "wide"
  }

  return (
    <div className="@container">
      <div className="flex flex-col gap-8 @3xl:flex-row">
        <nav
          aria-label={props.label}
          className={cn(
            "@3xl:sticky @3xl:top-6 @3xl:block @3xl:w-72 @3xl:shrink-0 @3xl:self-start",
            pickedItem && "hidden"
          )}
        >
          <ul className="flex flex-col gap-2">
            {props.items.map((item) => (
              <ItemButton
                key={item.key}
                item={item}
                selected={selection(item)}
                onSelect={() => props.onPick(item.key)}
              />
            ))}
          </ul>
        </nav>
        <div
          className={cn("min-w-0 flex-1 @3xl:block", !pickedItem && "hidden")}
        >
          <Detail
            key={shown.key}
            item={shown}
            backLabel={props.backLabel}
            onBack={() => props.onPick(undefined)}
          />
        </div>
      </div>
    </div>
  )
}
