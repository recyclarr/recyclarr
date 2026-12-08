import { PowerOff } from "lucide-react"

import { Badge } from "@/components/ui/badge"

/**
 * Marks an instance that scheduled syncs and Sync all skip. It labels a setting, not a sync status,
 * so it never replaces `InstanceStatusBadge`; pages place it under that badge. Renders nothing for
 * an enabled instance.
 */
export function InstanceDisabledBadge(props: { enabled: boolean }) {
  if (props.enabled) return null
  return (
    <Badge variant="outline">
      <PowerOff /> Disabled
    </Badge>
  )
}
