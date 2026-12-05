import { StatusBadge, type StatusTone } from "@/components/status-badge"
import type { StatusKind } from "@/lib/instance-display"

const BADGES: Record<StatusKind, { label: string; tone: StatusTone }> = {
  syncing: { label: "Syncing", tone: "running" },
  error: { label: "Error", tone: "bad" },
  partial: { label: "Partial", tone: "attention" },
  healthy: { label: "Healthy", tone: "good" },
}

/**
 * The badge for an instance's status, from `instanceStatus`. Every page that shows an instance's
 * status uses this badge with the status line beside it, so the same state always looks the same.
 * Renders nothing before the first sync, when the status has no kind; the status line then says
 * "Never synced".
 */
export function InstanceStatusBadge(props: { kind?: StatusKind }) {
  if (!props.kind) return null
  return <StatusBadge {...BADGES[props.kind]} />
}
