import { StatusBadge, type StatusTone } from "@/components/status-badge"

import type { SyncResultKind } from "./sync-results-model"

/** The word and status tone of each sync result, for the badge and the page's Result stat. */
export const SYNC_RESULTS: Record<
  SyncResultKind,
  { label: string; tone: StatusTone }
> = {
  succeeded: { label: "Succeeded", tone: "good" },
  partial: { label: "Partial", tone: "attention" },
  failed: { label: "Failed", tone: "bad" },
  skipped: { label: "Skipped", tone: "neutral" },
  waiting: { label: "Waiting", tone: "waiting" },
  syncing: { label: "Syncing", tone: "running" },
}

/**
 * How one sync went for an instance or a resource type. It describes that sync only; an
 * instance's status today shows as `InstanceStatusBadge`.
 */
export function SyncResultBadge(props: { kind: SyncResultKind }) {
  return <StatusBadge {...SYNC_RESULTS[props.kind]} />
}
