import type { LucideIcon } from "lucide-react"

import { cn } from "cn"

import { STATUS_TONES, type StatusTone } from "@/components/status-badge"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * One number or fact about the page, such as how many instances need attention. `value` is
 * absent while it loads. `tone` gives it the icon and color of that status (`StatusTone`), the
 * same as its status badge; only `attention` and `bad` color the value itself, so a calm page
 * stays calm. `note` is a short line of context, such as when something last happened.
 */
export type PageStat = {
  label: string
  value?: string | number
  note?: string
  tone?: StatusTone
  icon?: LucideIcon
}

function StatIcon(props: { stat: PageStat }) {
  const { tone } = props.stat
  const Icon = tone ? STATUS_TONES[tone].icon : props.stat.icon
  if (!Icon) return null
  return (
    <Icon
      aria-hidden
      className={cn(
        "size-4 shrink-0",
        tone ? STATUS_TONES[tone].text : "text-muted-foreground"
      )}
    />
  )
}

function StatValue(props: { stat: PageStat }) {
  const { value, tone } = props.stat
  if (value === undefined) return <Skeleton className="h-5 w-10" />
  return (
    <span
      className={cn(
        "text-lg font-semibold tabular-nums",
        (tone === "attention" || tone === "bad") && STATUS_TONES[tone].text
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
