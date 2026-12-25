import { Search } from "lucide-react"

import { Input } from "./ui/input"

/**
 * Filters a list as the user types. Place it directly above the list. `label` is for screen
 * readers; `placeholder` says what the search matches when that is more than the items' names.
 */
export function SearchInput(props: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="relative">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={props.label}
        placeholder={props.placeholder}
        className="pl-8"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  )
}
