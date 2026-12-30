import type { InstanceResponse } from "@/api/generated/recyclarr"
import type { ConfigInstance } from "@/components/config-page"

import { instanceProblemAlert } from "./instance-problem-alert"

/** An instance and the version Recyclarr read from Sonarr or Radarr, absent when it could not. */
export type LiveInstance = { instance: InstanceResponse; version?: string }

/**
 * The instance as its configuration pages take it. They are read-only for every instance until the
 * server can store changes to a configuration; the General page, which it can store, decides itself.
 */
export const configInstance = ({
  instance,
  version,
}: LiveInstance): ConfigInstance => ({
  name: instance.name,
  service: instance.service,
  version,
  file: instance.file ?? undefined,
  readOnly: true,
  problem: instanceProblemAlert(instance),
})
