import { useId } from "react"

import { cn } from "cn"

import { SearchMatch } from "./search-match"
import { Checkbox } from "./ui/checkbox"

/**
 * One line of a `CheckList`. `note` is a short gray fact beside the name, such as "Added". A
 * `locked` line shows its state but cannot change.
 */
export type CheckItem = {
  id: string
  name: string
  checked: boolean
  note?: string
  locked?: boolean
}

/**
 * Names the user turns on or off, such as the custom formats to add. `heading` names the list;
 * `headingHidden` leaves it to screen readers where a title above the list already shows it. `search`
 * is what the user searched for, highlighted in the heading and the names.
 */
export function CheckList(props: {
  heading: string
  headingHidden?: boolean
  /** 4 under a title of its own. */
  headingLevel?: 3 | 4
  search?: string
  items: CheckItem[]
  onChange: (id: string, checked: boolean) => void
}) {
  const { search, onChange } = props
  const listId = useId()
  const Heading = props.headingLevel === 4 ? "h4" : "h3"
  return (
    <section className="flex min-w-0 flex-col gap-1 text-sm">
      <Heading
        id={listId}
        className={cn("font-medium", props.headingHidden && "sr-only")}
      >
        <SearchMatch
          text={props.heading}
          term={props.headingHidden ? undefined : search}
        />
      </Heading>
      <ul aria-labelledby={listId} className="flex flex-col">
        {props.items.map((item) => {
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
              />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                <label htmlFor={id} className="min-w-0 wrap-anywhere">
                  <SearchMatch text={item.name} term={search} />
                </label>
                {item.note && (
                  <span className="text-xs text-muted-foreground">
                    {item.note}
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
