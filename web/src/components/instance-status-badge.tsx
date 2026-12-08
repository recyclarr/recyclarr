import { StatusBadge, type StatusTone } from "@/components/status-badge"
import type { StatusKind } from "@/lib/instance-display"

const BADGES: Record<StatusKind, { label: string; tone: StatusTone }> = {
  syncing: { label: "Syncing", tone: "running" },
  error: { label: "Error", tone: "bad" },
  partial: { label: "Partial", tone: "attention" },
  healthy: { label: "Healthy", tone: "good" },
  never: { label: "Never synced", tone: "neutral" },
}

/**
 * The badge for an instance's status, from `instanceStatus`. Every page that shows an instance's
 * status uses this badge, so the same state always looks the same.
 */
export function InstanceStatusBadge(props: { kind: StatusKind }) {
  return <StatusBadge {...BADGES[props.kind]} />
}
