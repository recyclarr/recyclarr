import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "cn"

import { STATUS_TONES, type StatusTone } from "./status-badge"
import { Badge } from "./ui/badge"
import { Skeleton } from "./ui/skeleton"

/**
 * One fact in the line under a page title, such as "4 instances" or "next sync 5:00 PM". `value`
 * follows `text` in bold. `tone` shows the fact in the color and icon of that status, the same as
 * its status badge. `loading` stands in for a fact whose data has not arrived.
 */
export type PageFact =
  { text: string; value?: string; tone?: StatusTone } | { loading: true }

function Fact(props: { fact: PageFact }) {
  const { fact } = props
  if ("loading" in fact) return <Skeleton className="h-4 w-20" />
  const tone = fact.tone && STATUS_TONES[fact.tone]
  return (
    <span className={cn("flex items-center gap-1", tone?.text)}>
      {tone && (
        <tone.icon
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            fact.tone === "running" && "animate-spin"
          )}
        />
      )}
      {fact.text}
      {fact.value && (
        <span className="font-medium text-foreground">{fact.value}</span>
      )}
    </span>
  )
}

/** The facts joined by middle dots; a dot stays at the end of a line when the facts wrap. */
function Facts(props: { facts: PageFact[] }) {
  const last = props.facts.length - 1
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
      {props.facts.map((fact, i) => (
        <div key={i} className="flex items-center gap-2">
          <Fact fact={fact} />
          {i < last && !("loading" in fact) && <span aria-hidden>·</span>}
        </div>
      ))}
    </div>
  )
}

/**
 * The top of every page inside `AppFrame`: the page title (`h1`), the page's main actions on the
 * right, and a thin line that separates both from the content. On narrow screens the actions wrap
 * below the title. `facts` is a line under the title with what the user checks on every visit,
 * such as counts and the next sync; a status, such as a sync's result, is a fact with a `tone`. Leave
 * out a fact whose data cannot load; an alert on the page says why. Add a `description` only when
 * the title alone does not say what the page covers; never repeat the title in it. `label` is a
 * quiet gray tag beside the title for a mode that changes how to read the whole page, such as a
 * preview sync; never a status. `children` go under the title, above the line; use it only for
 * `PageStats`.
 */
export function PageHeader(props: {
  title: string
  facts?: PageFact[]
  description?: string
  label?: { text: string; icon: LucideIcon }
  actions?: ReactNode
  children?: ReactNode
}) {
  const { label } = props
  return (
    <header className="flex flex-col gap-4 border-b pb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-heading text-2xl font-semibold">
              {props.title}
            </h1>
            {label && (
              <Badge variant="outline">
                <label.icon aria-hidden />
                {label.text}
              </Badge>
            )}
          </div>
          {props.facts && props.facts.length > 0 && (
            <Facts facts={props.facts} />
          )}
          {props.description && (
            <p className="text-muted-foreground">{props.description}</p>
          )}
        </div>
        {props.actions && (
          <div className="flex flex-wrap gap-2">{props.actions}</div>
        )}
      </div>
      {props.children}
    </header>
  )
}
