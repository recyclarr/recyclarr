import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react"

import type {
  OutcomeCountsResponse,
  OutcomeResponse,
  OutcomeSeverity,
} from "@/api/generated/recyclarr"
import type { StatusTone } from "@/components/status-badge"

/**
 * Words, icon, and colors of each severity; counts, icons, and alerts share them. `tone` colors a
 * count of errors or warnings; notes stay gray.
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

/** "1 warning", "3 notes". */
export function severityCount(severity: OutcomeSeverity, n: number) {
  const { one, many } = SEVERITIES[severity]
  return `${n} ${n === 1 ? one : many}`
}

export const NO_OUTCOMES: OutcomeCountsResponse = {
  error: 0,
  warning: 0,
  info: 0,
}

/**
 * Counts `outcomes` by severity, each outcome on its own, the same way the server counts them
 * for the sync list and an instance's last sync (ADR-016).
 */
export const countOutcomes = (
  outcomes: OutcomeResponse[]
): OutcomeCountsResponse => ({
  error: outcomes.filter((o) => o.severity === "error").length,
  warning: outcomes.filter((o) => o.severity === "warning").length,
  info: outcomes.filter((o) => o.severity === "info").length,
})

export const addOutcomes = (
  a: OutcomeCountsResponse,
  b?: OutcomeCountsResponse | null
): OutcomeCountsResponse =>
  b
    ? {
        error: a.error + b.error,
        warning: a.warning + b.warning,
        info: a.info + b.info,
      }
    : a
