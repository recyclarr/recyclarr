import type { ReactNode } from "react"

import { cn } from "cn"

import type {
  OutcomeCountsResponse,
  SupportedServices,
} from "@/api/generated/recyclarr"

import { LabelTag, type Label } from "./label-tag"
import { OutcomeIcon } from "./outcome-icon"
import { ServiceLogo } from "./service-logo"
import { STATUS_TONES, type StatusTone } from "./status-badge"
import { Skeleton } from "./ui/skeleton"

/**
 * One fact in the line under a page title, such as "4 instances" or "next sync 5:00 PM". `value`
 * follows `text` in bold. `tone` shows the fact in the color and icon of that status, the same as
 * its status badge. `outcomes` adds an `OutcomeIcon` after a status fact, such as a sync's result.
 * `loading` stands in for a fact whose data has not arrived.
 */
export type PageFact =
  | {
      text: string
      value?: string
      tone?: StatusTone
      outcomes?: OutcomeCountsResponse
    }
  | { loading: true }

function Fact(props: { fact: PageFact }) {
  const { fact } = props
  if ("loading" in fact) return <Skeleton className="h-4 w-20" />
  const tone = fact.tone && STATUS_TONES[fact.tone]
  return (
    <span className="flex items-center gap-2">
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
      <OutcomeIcon outcomes={fact.outcomes} />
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
 * The top of every page inside `AppFrame`: the page title (`h1`), optional `actions` for the whole
 * page on the right (main action last; UX rules, Page layout), and a thin line that separates both
 * from the content. On narrow screens the actions wrap below the title, and on a page with a
 * `ListDetail` the line moves below its dropdown. `facts` is
 * a line under the title with what the user checks on every visit, such as counts and the next
 * sync; a status, such as a sync's result, is a fact with a `tone`. Leave out a fact whose data
 * cannot load; an alert on the page says why. Add a `description` only when the title alone does
 * not say what the page covers; never repeat the title in it. `label` is a
 * `LabelTag` beside the title for a mode that changes how to read the whole page, such as a
 * preview sync; never a status. `service` is for the page of one instance: its logo sits before the
 * title, with a placeholder while it is "loading".
 */
export function PageHeader(props: {
  title: string
  service?: SupportedServices | "loading"
  facts?: PageFact[]
  description?: string
  label?: Label
  actions?: ReactNode
}) {
  return (
    <header className="group/header @container">
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-4 border-b pb-4",
          // The dropdown of a narrow `ListDetail` draws the line instead
          "group-has-[~[data-slot=list-detail],~*_[data-slot=list-detail]]/header:@max-3xl:border-b-0",
          "group-has-[~[data-slot=list-detail],~*_[data-slot=list-detail]]/header:@max-3xl:pb-0"
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          {props.service === "loading" ? (
            <Skeleton className="size-10 shrink-0 rounded-full" />
          ) : (
            props.service && <ServiceLogo service={props.service} size="lg" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="font-heading text-2xl font-semibold wrap-anywhere">
                {props.title}
              </h1>
              {props.label && <LabelTag label={props.label} />}
            </div>
            {props.facts && props.facts.length > 0 && (
              <Facts facts={props.facts} />
            )}
            {props.description && (
              <p className="text-muted-foreground">{props.description}</p>
            )}
          </div>
        </div>
        {props.actions && (
          <div className="flex flex-wrap gap-2 empty:hidden">
            {props.actions}
          </div>
        )}
      </div>
    </header>
  )
}
