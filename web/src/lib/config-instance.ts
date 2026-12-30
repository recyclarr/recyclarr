import type { InstanceResponse } from "@/api/generated/recyclarr"
import type { ConfigInstance } from "@/components/config-page"

/** An instance and the version Recyclarr read from Sonarr or Radarr, absent when it could not. */
export type LiveInstance = { instance: InstanceResponse; version?: string }

/** What the header of an instance's configuration pages shows. */
export const configInstance = ({
  instance,
  version,
}: LiveInstance): ConfigInstance => ({
  name: instance.name,
  service: instance.service,
  version,
  file: instance.file ?? undefined,
})
