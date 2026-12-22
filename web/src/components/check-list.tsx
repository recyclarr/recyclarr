import { useId } from "react"
import { Check, Minus } from "lucide-react"

import { cn } from "cn"

import { STATUS_TONES } from "./status-badge"
import { Checkbox } from "./ui/checkbox"

/**
 * One line of a `CheckList`. `note` is a short gray fact beside the name, such as "Required";
 * `warning` is what the current choice causes, such as "Removes 2 custom scores". A `locked` line
 * shows its state but cannot change.
 */
export type CheckItem = {
  id: string
  name: string
  checked: boolean
  note?: string
  warning?: string
  locked?: boolean
}

function Line(props: { item: CheckItem; htmlFor?: string }) {
  const { item, htmlFor } = props
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="min-w-0 wrap-anywhere">
          {item.name}
        </label>
      ) : (
        <span className="min-w-0 wrap-anywhere">{item.name}</span>
      )}
      {item.note && (
        <span className="text-xs text-muted-foreground">{item.note}</span>
      )}
      {item.warning && (
        <span
          id={htmlFor && `${htmlFor}-warning`}
          className={cn("text-xs", STATUS_TONES.attention.text)}
        >
          {item.warning}
        </span>
      )}
    </span>
  )
}

function ReadOnlyLine(props: { item: CheckItem }) {
  const { item } = props
  const Icon = item.checked ? Check : Minus
  return (
    <li
      className={cn(
        "flex items-start gap-2 py-1",
        !item.checked && "text-muted-foreground"
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <Line item={item} />
      {!item.checked && <span className="sr-only">(off)</span>}
    </li>
  )
}

/**
 * Names the user turns on or off, such as the profiles that use a custom format. `heading` names
 * the list; `headingHidden` leaves it to screen readers where the control around the list already
 * shows it. Without `onChange`, for a YAML instance, it is text with a check mark for each name
 * that is on.
 */
export function CheckList(props: {
  heading: string
  headingHidden?: boolean
  items: CheckItem[]
  onChange?: (id: string, checked: boolean) => void
}) {
  const { onChange } = props
  const listId = useId()
  return (
    <section className="flex min-w-0 flex-col gap-1 text-sm">
      <h3
        id={listId}
        className={cn("font-medium", props.headingHidden && "sr-only")}
      >
        {props.heading}
      </h3>
      <ul aria-labelledby={listId} className="flex flex-col">
        {props.items.map((item) => {
          if (!onChange) return <ReadOnlyLine key={item.id} item={item} />
          const id = `${listId}-${item.id}`
          return (
            <li
              key={item.id}
              className="flex items-start gap-2 py-1 any-pointer-coarse:py-3"
            >
              <Checkbox
                id={id}
                className="mt-0.5"
                checked={item.checked}
                disabled={item.locked}
                onCheckedChange={(value) => onChange(item.id, value === true)}
                aria-describedby={item.warning && `${id}-warning`}
              />
              <Line item={item} htmlFor={id} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
