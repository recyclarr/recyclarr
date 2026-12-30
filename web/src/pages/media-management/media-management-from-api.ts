import type {
  InstanceMediaManagementResponse,
  PropersAndRepacksModeResponse,
} from "@/api/generated/recyclarr"

import type { MediaManagementView } from "./media-management-page"

const SWITCH_VALUES: Partial<Record<string, string>> = {
  true: "Yes",
  false: "No",
}

/** The names Sonarr and Radarr use for the modes. */
const PROPERS_AND_REPACKS: Record<PropersAndRepacksModeResponse, string> = {
  preferAndUpgrade: "Prefer and upgrade",
  doNotUpgrade: "Do not upgrade automatically",
  doNotPrefer: "Do not prefer",
}

export const mediaManagementView = ({
  naming,
  propersAndRepacks,
}: InstanceMediaManagementResponse): MediaManagementView => ({
  naming: naming.map(({ setting, value, pattern, skipReason }) => ({
    setting,
    value: value ? (SWITCH_VALUES[value] ?? value) : undefined,
    pattern: pattern ?? undefined,
    skipReason: skipReason ?? undefined,
  })),
  fileManagement: [
    {
      setting: "propersAndRepacks",
      value: propersAndRepacks
        ? PROPERS_AND_REPACKS[propersAndRepacks]
        : undefined,
    },
  ],
})
