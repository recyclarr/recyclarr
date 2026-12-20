// Sample instances as the server reports them, for the stories of every page that lists them

import type {
  InstanceResponse,
  LastSyncResponse,
  OutcomeCountsResponse,
  SupportedServices,
} from "@/api/generated/recyclarr"

/** The Sonarr or Radarr version each sample instance reports after it syncs. */
export const SAMPLE_VERSIONS: Record<SupportedServices, string> = {
  sonarr: "4.0.10",
  radarr: "5.14.0",
}

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString()

/** The sync job of every sample instance's last sync. */
export const LAST_JOB_ID = "5e2d8a41-7c3b-4f60-9e1d-2a8b6c4f0d73"

const succeeded = (
  serviceVersion: string,
  outcomeCounts: OutcomeCountsResponse = { error: 0, warning: 0, info: 0 }
): LastSyncResponse => ({
  jobId: LAST_JOB_ID,
  finishedAt: minutesAgo(5),
  status: "succeeded",
  serviceVersion,
  outcomeCounts,
})

/** A sync five minutes ago that finished, but did not apply some changes. */
export const partial = (serviceVersion: string): LastSyncResponse => ({
  ...succeeded(serviceVersion),
  status: "partial",
})

export const failed = (
  failure: LastSyncResponse["failure"]
): LastSyncResponse => ({
  jobId: LAST_JOB_ID,
  finishedAt: minutesAgo(2 * 24 * 60),
  status: "failed",
  failure,
})

export const SONARR_MAIN: InstanceResponse = {
  name: "sonarr-main",
  service: "sonarr",
  source: "yaml",
  baseUrl: "http://sonarr:8989",
  file: "recyclarr.yml",
  enabled: true,
  status: "valid",
  errors: [],
  // Its last sync worked but reported a warning and two notes
  lastSync: succeeded(SAMPLE_VERSIONS.sonarr, {
    error: 0,
    warning: 1,
    info: 2,
  }),
}

export const RADARR_MAIN: InstanceResponse = {
  name: "radarr-main",
  service: "radarr",
  source: "yaml",
  baseUrl: "http://radarr:7878",
  file: "configs/radarr.yml",
  enabled: true,
  status: "valid",
  errors: [],
  lastSync: succeeded(SAMPLE_VERSIONS.radarr),
}

export const RADARR_4K: InstanceResponse = {
  name: "radarr-4k",
  service: "radarr",
  source: "api",
  baseUrl: "http://radarr-4k:7878",
  enabled: true,
  status: "valid",
  errors: [],
  lastSync: failed("serviceUnavailable"),
}

export const SAMPLE_INSTANCES = [SONARR_MAIN, RADARR_MAIN, RADARR_4K]

/** A YAML instance missing its required settings, so syncs leave it out. */
export const SONARR_ANIME_INVALID: InstanceResponse = {
  name: "sonarr-anime",
  service: "sonarr",
  source: "yaml",
  baseUrl: null,
  file: "configs/anime.yml",
  enabled: true,
  status: "leftOut",
  errors: [
    {
      field: "baseUrl",
      code: "valueRequired",
      detail: "base_url must be set",
      links: [],
    },
    {
      field: "apiKey",
      code: "valueRequired",
      detail: "api_key must be set",
      links: [],
    },
  ],
}

/** radarr-4k turned off in the UI: scheduled syncs and Sync all skip it. */
export const RADARR_4K_DISABLED: InstanceResponse = {
  ...RADARR_4K,
  enabled: false,
}

/** radarr-main with `enabled: false` in its file. */
export const RADARR_MAIN_DISABLED: InstanceResponse = {
  ...RADARR_MAIN,
  enabled: false,
}

export const BASE_URL_CLASH = {
  field: "baseUrl",
  code: "baseUrlShared",
  detail: "Shares its base URL with radarr-main",
  links: [],
  data: { instances: ["radarr-main"] },
}

/** radarr-4k after an upgrade added a check it fails: left out of syncs until fixed. */
export const RADARR_4K_INVALID: InstanceResponse = {
  ...RADARR_4K,
  status: "leftOut",
  errors: [BASE_URL_CLASH],
  lastSync: null,
}

/** sonarr-main after a YAML edit that failed its checks: syncs keep the last working settings. */
export const SONARR_MAIN_REJECTED: InstanceResponse = {
  ...SONARR_MAIN,
  status: "changeRejected",
  errors: [BASE_URL_CLASH],
}

export const RENAMED_GUIDE = {
  title: "v8.0 upgrade guide",
  url: "https://recyclarr.dev/guide/upgrade-guide/v8.0/#assign-scores-to",
}

/** An included file uses a renamed setting, so the instance cannot load. */
export const RENAMED_IN_INCLUDE = {
  code: "invalidInstanceConfig",
  detail:
    "Failed to parse include file: configs/includes/radarr-scores.yml: The `quality_profiles` element under `custom_formats` has been renamed to `assign_scores_to`.",
  links: [RENAMED_GUIDE],
}

/** A YAML instance whose included file uses a renamed setting: left out of syncs until fixed. */
export const RADARR_MAIN_RENAMED: InstanceResponse = {
  ...RADARR_MAIN,
  status: "leftOut",
  errors: [RENAMED_IN_INCLUDE],
  lastSync: null,
}
