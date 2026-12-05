import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Clock,
  LoaderCircle,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"

/**
 * How a status reads at a glance: `good` (worked), `attention` (needs a look but still works),
 * `bad` (failed), `running` (in progress now), `waiting` (queued, not started), and `neutral`
 * (did not run, nothing to judge).
 */
export type StatusTone =
  "good" | "attention" | "bad" | "running" | "waiting" | "neutral"

/**
 * The color and icon of each tone, shared by every status display (badges, page stats) so the
 * same state looks the same everywhere. `text` colors status text outside a badge.
 */
export const STATUS_TONES: Record<
  StatusTone,
  {
    variant: "secondary" | "destructive" | "warning" | "success"
    text: string
    icon: LucideIcon
  }
> = {
  good: { variant: "success", text: "text-success-text", icon: CircleCheck },
  attention: {
    variant: "warning",
    text: "text-warning-text",
    icon: TriangleAlert,
  },
  bad: {
    variant: "destructive",
    text: "text-destructive-text",
    icon: CircleAlert,
  },
  running: {
    variant: "secondary",
    text: "text-muted-foreground",
    icon: LoaderCircle,
  },
  waiting: { variant: "secondary", text: "text-muted-foreground", icon: Clock },
  neutral: {
    variant: "secondary",
    text: "text-muted-foreground",
    icon: CircleMinus,
  },
}

/**
 * The one look every status badge shares: each tone has its own color and icon, so the same state
 * looks the same wherever it shows. Status badges for a specific kind of status, such as
 * `InstanceStatusBadge`, choose the tone and label and render this; pages use those badges rather
 * than this one, so each status keeps one set of words.
 */
export function StatusBadge(props: { tone: StatusTone; label: string }) {
  const { variant, icon: Icon } = STATUS_TONES[props.tone]
  return (
    <Badge variant={variant}>
      <Icon className={props.tone === "running" ? "animate-spin" : undefined} />
      {props.label}
    </Badge>
  )
}
