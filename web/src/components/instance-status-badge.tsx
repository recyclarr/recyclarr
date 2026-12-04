import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { StatusKind } from "@/lib/instance-display"

const BADGES: Record<
  StatusKind,
  {
    label: string
    variant: "secondary" | "destructive" | "warning" | "success"
    icon: LucideIcon
  }
> = {
  syncing: { label: "Syncing", variant: "secondary", icon: LoaderCircle },
  error: { label: "Error", variant: "destructive", icon: CircleAlert },
  partial: { label: "Partial", variant: "warning", icon: TriangleAlert },
  healthy: { label: "Healthy", variant: "success", icon: CircleCheck },
}

/**
 * The badge for an instance's status, from `instanceStatus`. Every page that shows an instance's
 * status uses this badge with the status line beside it, so the same state always looks the same.
 * Renders nothing before the first sync, when the status has no kind; the status line then says
 * "Never synced".
 */
export function InstanceStatusBadge(props: { kind?: StatusKind }) {
  if (!props.kind) return null
  const { label, variant, icon: Icon } = BADGES[props.kind]
  return (
    <Badge variant={variant}>
      <Icon className={props.kind === "syncing" ? "animate-spin" : undefined} />
      {label}
    </Badge>
  )
}
