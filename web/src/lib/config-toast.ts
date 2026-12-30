import { toast } from "sonner"

import type { ConfigInstance } from "@/components/config-page"

import { SERVICE_NAMES } from "./instance-display"

/**
 * Says that a change to what an instance syncs is stored, such as "Custom Formats saved". Only
 * Recyclarr has it so far, so the message says when Sonarr or Radarr gets it. Not for the
 * instance's own settings, such as its name, which syncs never send.
 */
export function configChangedToast(instance: ConfigInstance, outcome: string) {
  toast.success(`${instance.name}: ${outcome}`, {
    description: `The next sync applies this to ${SERVICE_NAMES[instance.service]}.`,
  })
}
