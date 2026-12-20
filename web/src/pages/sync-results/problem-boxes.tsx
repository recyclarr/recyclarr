import {
  CircleAlert,
  Info,
  PanelRightOpen,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"

import { cn } from "cn"

import type { OutcomeSeverity } from "@/api/generated/recyclarr"
import type { StatusTone } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { InlineMarkdown } from "@/components/ui/inline-markdown"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import type { OutcomeList } from "./outcome-groups"
import { counted, type ResultProblem } from "./sync-results-model"

/**
 * Words, icon, and colors of each severity; counts and boxes share them. `tone` colors a count of
 * errors or warnings; notes stay gray.
 */
export const SEVERITIES: Record<
  OutcomeSeverity,
  {
    one: string
    many: string
    icon: LucideIcon
    tone?: StatusTone
    box: string
    title: string
  }
> = {
  error: {
    one: "error",
    many: "errors",
    icon: CircleAlert,
    tone: "bad",
    box: "border-destructive/30 bg-destructive/5",
    title: "text-destructive-text",
  },
  warning: {
    one: "warning",
    many: "warnings",
    icon: TriangleAlert,
    tone: "attention",
    box: "border-warning/30 bg-warning/5",
    title: "text-warning-text",
  },
  info: {
    one: "note",
    many: "notes",
    icon: Info,
    box: "bg-background",
    title: "text-foreground",
  },
}

/** Errors first, then warnings, then notes. */
export const SEVERITY_ORDER: readonly OutcomeSeverity[] = [
  "error",
  "warning",
  "info",
]

type HeadingLevel = 3 | 4

/**
 * The Show list button of a grouped problem and the side panel it opens: a table of every
 * outcome in the group, sorted by name. Columns marked `hideOnPhone` hide below 640 pixels so
 * the table fits without scrolling sideways.
 */
function OutcomeListPanel(props: { list: OutcomeList }) {
  const { list } = props
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <PanelRightOpen aria-hidden />
          Show list
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        {/* Right padding keeps a wrapping title clear of the close button */}
        <SheetHeader className="pr-12">
          <SheetTitle>{list.title}</SheetTitle>
          <SheetDescription>{list.description}</SheetDescription>
        </SheetHeader>
        {/* Focusable so keyboard users can scroll the list */}
        <div
          role="region"
          aria-label={list.title}
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto px-4 pb-4"
        >
          <Table>
            <TableHeader>
              <TableRow>
                {list.columns.map((c) => (
                  <TableHead
                    key={c.heading}
                    className={cn(
                      c.numeric && "text-right",
                      c.hideOnPhone && "hidden sm:table-cell"
                    )}
                  >
                    {c.heading}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.rows.map((row) => (
                <TableRow key={row.key}>
                  {row.cells.map((cell, i) => {
                    const column = list.columns[i]
                    return (
                      <TableCell
                        key={column?.heading ?? i}
                        className={cn(
                          column?.numeric && "text-right tabular-nums",
                          column?.hideOnPhone &&
                            "hidden font-mono text-xs text-muted-foreground sm:table-cell",
                          i === 0 && "whitespace-normal"
                        )}
                      >
                        {cell}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function ProblemBox(props: {
  severity: OutcomeSeverity
  problems: ResultProblem[]
  level: HeadingLevel
}) {
  if (props.problems.length === 0) return null
  const { icon: Icon, box, title, one, many } = SEVERITIES[props.severity]
  const Heading = props.level === 3 ? "h3" : "h4"
  return (
    <section className={cn("flex flex-col gap-2 rounded-lg border p-3", box)}>
      <Heading className={cn("flex items-center gap-2 font-medium", title)}>
        <Icon aria-hidden className="size-4" />
        {counted(props.problems.length, one, many)}
      </Heading>
      <ul className="flex flex-col gap-2 sm:pl-6">
        {props.problems.map((p, i) => (
          <li key={i} className="flex flex-col items-start gap-1 wrap-anywhere">
            <span>
              {p.subject && <span className="font-medium">{p.subject}: </span>}
              <span className="text-muted-foreground">
                <InlineMarkdown text={p.message} />
              </span>
            </span>
            {p.list && <OutcomeListPanel list={p.list} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * One box per severity, colored by it, errors first. Renders nothing without problems. `level`
 * is the heading level of each box's title, one below the heading the boxes sit under.
 */
export function ProblemBoxes(props: {
  problems: ResultProblem[]
  level: HeadingLevel
}) {
  return SEVERITY_ORDER.map((s) => (
    <ProblemBox
      key={s}
      severity={s}
      level={props.level}
      problems={props.problems.filter((p) => p.severity === s)}
    />
  ))
}
