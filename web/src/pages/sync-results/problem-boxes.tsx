import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react"

import { cn } from "cn"

import type { OutcomeSeverity } from "@/api/generated/recyclarr"
import { InlineMarkdown } from "@/components/ui/inline-markdown"

import { counted, type ResultProblem } from "./sync-results-model"

/** Words, icon, and colors of each severity; chips and boxes share them. */
export const SEVERITIES: Record<
  OutcomeSeverity,
  {
    one: string
    many: string
    icon: LucideIcon
    chip: "destructive" | "warning" | "secondary"
    box: string
    title: string
  }
> = {
  error: {
    one: "error",
    many: "errors",
    icon: CircleAlert,
    chip: "destructive",
    box: "border-destructive/30 bg-destructive/5",
    title: "text-destructive-text",
  },
  warning: {
    one: "warning",
    many: "warnings",
    icon: TriangleAlert,
    chip: "warning",
    box: "border-warning/30 bg-warning/5",
    title: "text-warning-text",
  },
  info: {
    one: "note",
    many: "notes",
    icon: Info,
    chip: "secondary",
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
          <li key={i} className="wrap-anywhere">
            {p.subject && <span className="font-medium">{p.subject}: </span>}
            <span className="text-muted-foreground">
              <InlineMarkdown text={p.message} />
            </span>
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
