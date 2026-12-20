import { PowerOff } from "lucide-react"

import { LabelTag, type Label } from "@/components/label-tag"

const DISABLED_LABEL: Label = { text: "Disabled", icon: PowerOff }

/**
 * Marks an instance that scheduled syncs and Sync all skip. It labels a setting, not a sync status,
 * so it never replaces `InstanceStatusBadge`; pages place it under that badge. Renders nothing for
 * an enabled instance.
 */
export function InstanceDisabledBadge(props: { enabled: boolean }) {
  if (props.enabled) return null
  return <LabelTag label={DISABLED_LABEL} />
}
