import { CircleAlert, CircleCheck, type LucideIcon } from "lucide-react"

import { cn } from "cn"

import { Skeleton } from "@/components/ui/skeleton"

/**
 * One number or fact about the page, such as how many instances need attention. `value` is
 * absent while it loads. `tone` colors it: `good` when all is well, `attention` when the user
 * should look. `note` is a short line of context, such as when something last happened.
 */
export type PageStat = {
  label: string
  value?: string | number
  note?: string
  tone?: "good" | "attention"
  icon?: LucideIcon
}

function StatIcon(props: { stat: PageStat }) {
  const { tone, icon } = props.stat
  const Icon =
    tone === "attention" ? CircleAlert : tone === "good" ? CircleCheck : icon
  if (!Icon) return null
  return (
    <Icon
      aria-hidden
      className={cn(
        "size-4 shrink-0",
        tone === "attention" && "text-destructive",
        tone === "good" && "text-primary",
        !tone && "text-muted-foreground"
      )}
    />
  )
}

function StatValue(props: { stat: PageStat }) {
  const { value } = props.stat
  if (value === undefined) return <Skeleton className="h-5 w-10" />
  return (
    <span
      className={cn(
        "text-lg font-semibold tabular-nums",
        props.stat.tone === "attention" && "text-destructive"
      )}
    >
      {value}
    </span>
  )
}

/**
 * A few facts about a page that the user checks at a glance on every visit, such as counts that
 * need attention: a small label above each larger value, separated by lines on wider screens.
 * Place it in `PageHeader`, under the title. A value that cannot load should read "Unknown", with
 * an alert on the page that says why.
 */
export function PageStats(props: { stats: PageStat[] }) {
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-3">
      {props.stats.map((stat) => (
        <div
          key={stat.label}
          className="flex flex-col gap-0.5 sm:not-first:border-l sm:not-first:pl-6"
        >
          <dt className="text-xs text-muted-foreground">{stat.label}</dt>
          <dd className="flex items-center gap-1.5">
            <StatValue stat={stat} />
            <StatIcon stat={stat} />
          </dd>
          {stat.note && (
            <dd className="text-xs text-muted-foreground">{stat.note}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}
