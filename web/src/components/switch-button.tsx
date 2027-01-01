import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { Check, ChevronDown } from "lucide-react"

import { Button } from "./ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu"

/** One item of the list and the address of its page. Names are unique within a list. */
export type SwitchItem = { name: string; href: string }

/**
 * A page header's button that leads from one item's page straight to another's, for items the
 * sidebar does not list, such as quality profiles. `items` is the whole list in its own order, with
 * the item on the page, `current`, marked. It shows nothing when there is no other item. Picking one
 * replaces the history entry, so Back still leads to the page the user came from.
 */
export function SwitchButton(props: {
  /** What the button switches, such as "profile". */
  kind: string
  current: string
  items: SwitchItem[]
}) {
  const { kind, current, items } = props
  if (items.every((item) => item.name === current)) return null
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          Switch {kind} <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-auto max-w-(--radix-dropdown-menu-content-available-width) min-w-(--radix-dropdown-menu-trigger-width)"
      >
        {items.map(({ name, href }) => {
          const isCurrent = name === current
          return (
            <DropdownMenuItem key={href} asChild>
              <Link
                to={href}
                replace
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "justify-between gap-4",
                  isCurrent && "font-medium text-primary"
                )}
              >
                <span className="min-w-0 wrap-anywhere">{name}</span>
                {isCurrent && <Check aria-hidden />}
              </Link>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
