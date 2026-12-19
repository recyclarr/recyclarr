import { useState, type ReactNode } from "react"
import { ChevronRight, ChevronsDownUp } from "lucide-react"

import { cn } from "cn"

import { Button } from "./ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible"

/**
 * One section: its title and status on the first line, an optional `line` under them, and the
 * `details` it opens to. A section without details is a plain row.
 */
export type ExpandableItem = {
  key: string
  title: string
  status?: ReactNode
  line?: ReactNode
  details?: ReactNode
}

function SectionLine(props: { item: ExpandableItem }) {
  const { item } = props
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{item.title}</span>
        {item.status}
      </span>
      {item.line}
    </span>
  )
}

/**
 * Rows inside one item, such as the resource types of one instance's results, divided by thin
 * lines on the page background (UX rules, Lists). A section with `details` opens and closes from
 * its line; its details show under it, indented and joined to it by a line on the left. Every
 * section starts open, for pages the user comes to read; with two or more that open, Collapse
 * all sits right above them, and there is no Expand all. Sections go one level deep. `label`
 * names what Collapse all closes for screen readers, such as "radarr-4k resource types". `level`
 * is the heading level of each section's line.
 */
export function ExpandableList(props: {
  items: ExpandableItem[]
  label: string
  level: 2 | 3 | 4
}) {
  const openable = props.items.filter((i) => i.details).map((i) => i.key)
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(openable))
  const Heading = `h${props.level}` as const

  function toggle(key: string, value: boolean) {
    setOpen((current) => {
      const next = new Set(current)
      if (value) next.add(key)
      else next.delete(key)
      return next
    })
  }

  return (
    <div className="flex flex-col">
      {openable.length > 1 && (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="xs"
            disabled={!openable.some((key) => open.has(key))}
            aria-label={`Collapse all ${props.label}`}
            onClick={() => setOpen(new Set())}
          >
            <ChevronsDownUp /> Collapse all
          </Button>
        </div>
      )}
      <ul className="flex flex-col divide-y">
        {props.items.map((item) =>
          item.details ? (
            <Collapsible
              key={item.key}
              open={open.has(item.key)}
              onOpenChange={(value) => toggle(item.key, value)}
              asChild
            >
              <li>
                <Heading className="flex">
                  <CollapsibleTrigger className="flex flex-1 items-start gap-2 rounded-md py-3 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50">
                    <ChevronRight
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform",
                        open.has(item.key) && "rotate-90"
                      )}
                    />
                    <SectionLine item={item} />
                  </CollapsibleTrigger>
                </Heading>
                <CollapsibleContent className="mb-3 ml-2 flex flex-col gap-4 border-l-2 py-1 pl-5">
                  {item.details}
                </CollapsibleContent>
              </li>
            </Collapsible>
          ) : (
            <li key={item.key} className="flex items-start gap-2 py-3">
              <span aria-hidden className="size-4 shrink-0" />
              <SectionLine item={item} />
            </li>
          )
        )}
      </ul>
    </div>
  )
}
