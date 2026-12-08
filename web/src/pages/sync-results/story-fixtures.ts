// Sample syncs and fake API answers shared by the sync results stories. Sizes follow real guide
// data: about 50 custom formats per instance, profiles with 20 to 30 qualities and up to 48 scores.

import { http, HttpResponse } from "msw"

import type {
  CustomFormatItemResponse,
  CustomFormatPipelineResponse,
  GetSyncJobResponse,
  InstanceSnapshotResponse,
  OutcomeResponse,
  OutcomeSeverity,
  QualityProfileLayoutResponse,
  QualitySizeItemResponse,
  RadarrQualityProfileItemResponse,
  ResourceAction,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
} from "@/api/generated/recyclarr"

import type { ResourceTypeKey } from "@/lib/resource-types"

import { answering, never, problem } from "../instances/story-fixtures"
import { finishedView } from "./sync-results-model"

export const JOB = "/api/v1/sync/jobs/:id"
export const RESULTS = "/api/v1/sync/jobs/:id/results"

export const JOB_ID = "0b6f3c1e-2a4d-4e8b-9c7f-5d1a2b3c4d5e"
export const OTHER_JOB_ID = "9a1c7e52-4b3d-4f8a-8e6c-1d2b3a4c5e6f"

const planned = <T>(desired: T, current: T | null, changed: boolean) => ({
  desired,
  current,
  changed,
})

const slug = (name: string) => name.toLowerCase().replaceAll(" ", "-")

function cf(name: string, action: ResourceAction): CustomFormatItemResponse {
  const created = action === "create"
  return {
    action,
    identity: { trashId: slug(name), name },
    selectionProvenance: {
      source: "flatConfig",
      inclusionReason: "none",
      profileNames: [],
    },
    name: planned(name, created ? null : name, created),
    includeWhenRenaming: planned(false, created ? null : false, false),
    specifications: [],
  }
}

const formats = (names: string[], action: ResourceAction) =>
  names.map((n) => cf(n, action))

type ProfileShape = {
  qualities: number
  scores: number
  changedScores?: number
  changedFields?: (keyof RadarrQualityProfileItemResponse)[]
}

function profile(
  name: string,
  action: ResourceAction,
  shape: ProfileShape
): RadarrQualityProfileItemResponse {
  const changed = (key: keyof RadarrQualityProfileItemResponse) =>
    action === "update" && (shape.changedFields ?? []).includes(key)
  const field = <T>(key: keyof RadarrQualityProfileItemResponse, value: T) => ({
    reason: "set" as const,
    value: planned(value, action === "create" ? null : value, changed(key)),
  })
  const layout: QualityProfileLayoutResponse[] = Array.from(
    { length: shape.qualities },
    (_, i) => ({ kind: "quality", name: `Quality ${i + 1}`, allowed: i < 2 })
  )
  return {
    action,
    identity: { kind: "guideBacked", name, trashId: slug(name) },
    name: planned(name, action === "create" ? null : name, false),
    language: field("language", "Original"),
    upgradeAllowed: field<boolean | null>("upgradeAllowed", true),
    upgradeUntilQuality: field("upgradeUntilQuality", "Bluray-2160p"),
    upgradeUntilScore: field<number | null>("upgradeUntilScore", 10000),
    minimumFormatScore: field<number | null>("minimumFormatScore", 0),
    minimumUpgradeFormatScore: field<number | null>(
      "minimumUpgradeFormatScore",
      1
    ),
    qualities: field("qualities", layout),
    customFormatScores: Array.from({ length: shape.scores }, (_, i) => ({
      name: `Format ${i + 1}`,
      reason: "set" as const,
      value: planned(100, 100, i < (shape.changedScores ?? 0)),
    })),
  }
}

function size(
  quality: string,
  action: ResourceAction
): QualitySizeItemResponse {
  const value = (v: number) => ({ kind: "numeric" as const, value: v })
  const updated = action === "update"
  return {
    action,
    quality,
    minimum: planned(value(20), value(20), false),
    preferred: planned(value(95), value(updated ? 80 : 95), updated),
    maximum: planned(value(100), value(100), false),
  }
}

const sizes = (names: string[], updated: number) =>
  names.map((q, i) => size(q, i < updated ? "update" : "unchanged"))

function outcome(
  severity: OutcomeSeverity,
  subject: string,
  message: string,
  kind = "customFormat"
): OutcomeResponse {
  return {
    code: "sample",
    severity,
    blocking: false,
    message,
    subject: { kind, name: subject },
  }
}

const cfPipeline = (
  p: Partial<CustomFormatPipelineResponse>
): CustomFormatPipelineResponse => ({
  status: "succeeded",
  outcomes: [],
  items: [],
  deletes: [],
  ...p,
})

const RADARR_SIZES = [
  "SDTV",
  "DVD",
  "HDTV-720p",
  "WEBDL-720p",
  "Bluray-720p",
  "HDTV-1080p",
  "WEBDL-1080p",
  "Bluray-1080p",
  "Remux-1080p",
  "HDTV-2160p",
  "WEBDL-2160p",
  "Bluray-2160p",
  "Remux-2160p",
  "BR-DISK",
  "Raw-HD",
]

const SONARR_SIZES = [
  "SDTV",
  "DVD",
  "HDTV-720p",
  "WEBDL-720p",
  "WEBRip-720p",
  "Bluray-720p",
  "HDTV-1080p",
  "WEBDL-1080p",
  "WEBRip-1080p",
  "Bluray-1080p",
  "Bluray-1080p Remux",
  "WEBDL-2160p",
  "Bluray-2160p",
  "Bluray-2160p Remux",
]

const UHD_UNCHANGED = [
  "UHD Bluray Tier 01",
  "UHD Bluray Tier 02",
  "UHD Bluray Tier 03",
  "WEB Tier 01",
  "WEB Tier 02",
  "WEB Tier 03",
  "Repack/Proper",
  "Repack2",
  "Repack3",
  "DV HDR10",
  "DV",
  "HDR10",
  "HDR",
  "HLG",
  "PQ",
  "TrueHD ATMOS",
  "DTS X",
  "ATMOS (undefined)",
  "DD+ ATMOS",
  "TrueHD",
  "DTS-HD MA",
  "FLAC",
  "PCM",
  "DTS-HD HRA",
  "DD+",
  "DTS-ES",
  "DTS",
  "AAC",
  "DD",
  "AMZN",
  "ATVP",
  "DSNP",
  "HMAX",
  "MA",
  "NF",
  "PCOK",
  "PMTP",
  "BR-DISK",
  "LQ",
]

const FIRST_SYNC_FORMATS = [
  "WEB Tier 01",
  "WEB Tier 02",
  "WEB Tier 03",
  "WEB Scene",
  "Repack/Proper",
  "Repack v2",
  "Repack v3",
  "AMZN",
  "ATVP",
  "CC",
  "DCU",
  "DSNP",
  "HBO",
  "HMAX",
  "HULU",
  "iT",
  "MAX",
  "NF",
  "PCOK",
  "PMTP",
  "QIBI",
  "RED",
  "STAN",
  "SYFY",
  "4OD",
  "ALL4",
  "AUBC",
  "CBC",
  "CRAV",
  "CRiT",
  "DSCP",
  "FOD",
  "HTSR",
  "ITVX",
  "MY5",
  "NLZ",
  "OViD",
  "SHO",
  "TVer",
  "TVING",
  "U-NEXT",
  "VIAP",
  "VRV",
  "DV HDR10+",
  "DV HDR10",
  "DV",
  "HDR10+",
  "HDR10",
  "HDR",
  "BR-DISK",
  "LQ",
  "LQ (Release Title)",
  "Extras",
  "Upscaled",
  "x265 (HD)",
  "Bad Dual Groups",
  "No-RlsGroup",
  "Obfuscated",
]

/**
 * A scheduled sync of five instances: two partial, one unreachable, one first sync with many
 * changes, and one with nothing to change.
 */
export const PARTIAL_RESULTS: SyncJobResultsResponse = {
  id: JOB_ID,
  status: "partial",
  instances: [
    {
      service: "radarr",
      name: "radarr-4k",
      status: "partial",
      pipelines: {
        customFormats: cfPipeline({
          items: [
            ...formats(
              [
                "HDR10+ Boost",
                "DV HDR10+ Boost",
                "DV (Disk)",
                "DV (w/o HDR fallback)",
                "SDR",
                "Generated Dynamic HDR",
              ],
              "create"
            ),
            ...formats(["x265 (HD)", "Upscaled", "Bad Dual Groups"], "update"),
            ...formats(UHD_UNCHANGED, "unchanged"),
          ],
          deletes: [{ trashId: "old", name: "Old Release Group" }],
          outcomes: [
            outcome(
              "warning",
              "HDR Formats",
              "The group's `select` names **DV HDR10**, which the group already includes by default.",
              "customFormatGroup"
            ),
            outcome(
              "warning",
              "Streaming Services",
              "The group's `exclude` names **iT**, which has no effect unless `select_all` is set.",
              "customFormatGroup"
            ),
            outcome(
              "info",
              "DV HDR10+ Boost",
              "A custom format that already existed in Radarr is now managed by Recyclarr."
            ),
          ],
        }),
        qualityProfiles: {
          status: "partial",
          items: [
            profile("UHD Bluray + WEB", "update", {
              qualities: 30,
              scores: 48,
              changedScores: 14,
              changedFields: ["minimumFormatScore"],
            }),
            profile("Remux + WEB 2160p", "unchanged", {
              qualities: 30,
              scores: 48,
            }),
          ],
          outcomes: [
            outcome(
              "error",
              "HD Bluray + WEB",
              "Radarr rejected the update: the upgrade-until quality is not allowed in the profile.",
              "qualityProfile"
            ),
            outcome(
              "warning",
              "UHD Bluray + WEB",
              "The minimum custom format score (500) is higher than any release can reach (350).",
              "qualityProfile"
            ),
            outcome(
              "info",
              "Remux + WEB 2160p",
              "A quality profile that already existed in Radarr is now managed by Recyclarr.",
              "qualityProfile"
            ),
          ],
        },
        qualitySizes: {
          status: "succeeded",
          outcomes: [],
          items: sizes(RADARR_SIZES, 4),
        },
        naming: {
          status: "succeeded",
          outcomes: [],
          settings: {
            action: "update",
            renameMovies: planned(true, true, false),
            standardMovieFormat: planned("new", "old", true),
            movieFolderFormat: planned("new", "old", true),
          },
        },
        mediaManagement: {
          status: "succeeded",
          settings: {
            action: "unchanged",
            propersAndRepacks: planned("doNotPrefer", "doNotPrefer", false),
          },
        },
      },
    },
    {
      service: "sonarr",
      name: "sonarr-anime",
      status: "partial",
      pipelines: {
        customFormats: cfPipeline({
          status: "failed",
          outcomes: [
            outcome(
              "error",
              "Anime BD Tier 01 (Top SeaDex Muxers)",
              "Cannot sync: more than one Sonarr custom format has this name."
            ),
            outcome(
              "error",
              "Anime Dual Audio",
              "More than one trash ID uses this name, so none of them sync."
            ),
            outcome(
              "warning",
              "Anime Optional",
              "The group's `select` names **Uncensored**, which the group always includes.",
              "customFormatGroup"
            ),
            outcome(
              "warning",
              "Anime Streaming",
              "Skipped: no configured quality profile is in its compatibility list.",
              "customFormatGroup"
            ),
            outcome(
              "warning",
              "Anime Versions",
              "The group's `exclude` names **v0**, which has no effect unless `select_all` is set.",
              "customFormatGroup"
            ),
          ],
        }),
        qualityProfiles: {
          status: "blocked",
          blockedBy: "customFormat",
          items: [],
          outcomes: [],
        },
        qualitySizes: {
          status: "succeeded",
          outcomes: [],
          items: sizes(SONARR_SIZES, 2),
        },
        naming: {
          status: "succeeded",
          outcomes: [],
          settings: {
            action: "unchanged",
            seriesFolderFormat: planned("same", "same", false),
          },
        },
      },
    },
    {
      service: "radarr",
      name: "radarr-old",
      status: "failed",
      failure: "serviceUnavailable",
      pipelines: {},
    },
    {
      service: "sonarr",
      name: "sonarr-main",
      status: "succeeded",
      pipelines: {
        customFormats: cfPipeline({
          items: formats(FIRST_SYNC_FORMATS, "create"),
        }),
        qualityProfiles: {
          status: "succeeded",
          outcomes: [],
          items: [
            {
              ...profile("WEB-1080p", "create", { qualities: 22, scores: 31 }),
              qualitySizes: [],
            },
            {
              ...profile("WEB-2160p", "create", { qualities: 22, scores: 37 }),
              qualitySizes: [],
            },
          ],
        },
        qualitySizes: {
          status: "succeeded",
          outcomes: [],
          items: sizes(SONARR_SIZES, SONARR_SIZES.length),
        },
        naming: {
          status: "succeeded",
          outcomes: [],
          settings: {
            action: "update",
            renameEpisodes: planned(true, false, true),
            seriesFolderFormat: planned("new", "old", true),
            seasonFolderFormat: planned("new", "old", true),
            standardEpisodeFormat: planned("new", "old", true),
            dailyEpisodeFormat: planned("new", "old", true),
            animeEpisodeFormat: planned("new", "old", true),
          },
        },
        mediaManagement: {
          status: "succeeded",
          settings: {
            action: "update",
            propersAndRepacks: planned("doNotPrefer", "preferAndUpgrade", true),
          },
        },
      },
    },
    {
      service: "radarr",
      name: "radarr-kids",
      status: "succeeded",
      pipelines: {
        customFormats: cfPipeline({
          items: formats(UHD_UNCHANGED.slice(0, 20), "unchanged"),
        }),
        qualityProfiles: {
          status: "succeeded",
          outcomes: [],
          items: [
            profile("HD Bluray + WEB", "unchanged", {
              qualities: 24,
              scores: 20,
            }),
          ],
        },
        qualitySizes: {
          status: "succeeded",
          outcomes: [],
          items: sizes(RADARR_SIZES, 0),
        },
      },
    },
  ],
}

const hoursAgo = (hours: number) =>
  new Date(Date.now() - hours * 3_600_000).toISOString()

const snapshot = (
  name: string,
  status: InstanceSnapshotResponse["status"]
): InstanceSnapshotResponse => ({ name, status })

/** The job record of `results`: finished two hours ago, every instance in its progress. */
export function finishedJob(
  results: SyncJobResultsResponse,
  extra: Partial<GetSyncJobResponse> = {}
): GetSyncJobResponse {
  return {
    id: results.id,
    status: results.status === "succeeded" ? "Succeeded" : "Partial",
    trigger: "Scheduled",
    createdAt: hoursAgo(2.05),
    startedAt: hoursAgo(2.05),
    finishedAt: hoursAgo(2),
    instances: [],
    preview: false,
    progress: results.instances.map((i) => snapshot(i.name, i.status)),
    ...extra,
  }
}

export const instanceResult = (name: string) => {
  const found = PARTIAL_RESULTS.instances.find((i) => i.name === name)
  if (!found) throw new Error(`No sample instance named ${name}`)
  return found
}

/** A manual sync running now: one instance done, one syncing, one waiting. */
export const RUNNING_JOB: GetSyncJobResponse = {
  id: JOB_ID,
  status: "Running",
  trigger: "Manual",
  createdAt: hoursAgo(1 / 60),
  startedAt: hoursAgo(1 / 60),
  instances: [],
  preview: false,
  progress: [
    snapshot("sonarr-anime", "succeeded"),
    snapshot("radarr-4k", "running"),
    snapshot("sonarr-main", "pending"),
  ],
}

/** The same sync queued behind another one. */
export const WAITING_JOB: GetSyncJobResponse = {
  ...RUNNING_JOB,
  status: "Pending",
  startedAt: null,
  progress: RUNNING_JOB.progress.map((p) => ({ ...p, status: "pending" })),
}

/** A scheduled sync that did not run because another sync was running. */
export const SKIPPED_JOB: GetSyncJobResponse = {
  id: JOB_ID,
  status: "Skipped",
  trigger: "Scheduled",
  createdAt: hoursAgo(6),
  finishedAt: hoursAgo(6),
  scheduledFor: hoursAgo(6),
  skippedBecause: { jobId: OTHER_JOB_ID },
  instances: [],
  preview: false,
  progress: [],
}

/** The server stopped during radarr-4k, before sonarr-main started. */
export const INTERRUPTED_RESULTS: SyncJobResultsResponse = {
  id: JOB_ID,
  status: "partial",
  instances: [instanceResult("sonarr-anime")],
}

const STOPPED_PROGRESS = [
  snapshot("sonarr-anime", "partial"),
  snapshot("radarr-4k", "interrupted"),
  snapshot("sonarr-main", "notRun"),
]

export const INTERRUPTED_JOB = finishedJob(INTERRUPTED_RESULTS, {
  status: "Interrupted",
  progress: STOPPED_PROGRESS,
})

/** An unexpected error stopped the sync during radarr-4k, before sonarr-main started. */
export const FAULTED_RESULTS: SyncJobResultsResponse = {
  ...INTERRUPTED_RESULTS,
  status: "failed",
  fault: { reference: "7f3a9c2e" },
}

export const FAULTED_JOB = finishedJob(FAULTED_RESULTS, {
  status: "Failed",
  progress: STOPPED_PROGRESS,
})

/** An instance whose settings stopped every resource type before any ran. */
export const BLOCKED_INSTANCE: SyncInstanceResultsResponse = {
  service: "sonarr",
  name: "sonarr-4k",
  status: "failed",
  pipelines: {},
  planningOutcomes: [
    {
      code: "qualityProfileDuplicateName",
      severity: "error",
      blocking: true,
      message:
        "More than one configured quality profile is named **WEB-2160p**.",
      subject: { kind: "qualityProfile", name: "WEB-2160p" },
    },
    {
      code: "customFormatReferenceMismatch",
      severity: "warning",
      blocking: false,
      message:
        "The configuration names a trash ID that the guide does not have.",
      subject: {
        kind: "customFormat",
        trashId: "0f12c086e289cf966fa5948eac571f44",
      },
    },
  ],
}

/**
 * Every instance succeeded and nothing needed to change; sonarr-main's custom formats still
 * report a warning and a note.
 */
export const NOTHING_CHANGED_RESULTS: SyncJobResultsResponse = {
  id: JOB_ID,
  status: "succeeded",
  instances: [
    instanceResult("radarr-kids"),
    {
      ...instanceResult("radarr-kids"),
      name: "radarr-main",
    },
    {
      service: "sonarr",
      name: "sonarr-main",
      status: "succeeded",
      pipelines: {
        customFormats: cfPipeline({
          items: formats(FIRST_SYNC_FORMATS.slice(0, 30), "unchanged"),
          outcomes: [
            outcome(
              "warning",
              "Streaming Services",
              "The group's `exclude` names **iT**, which has no effect unless `select_all` is set.",
              "customFormatGroup"
            ),
            outcome(
              "info",
              "WEB Tier 01",
              "A custom format that already existed in Sonarr is now managed by Recyclarr."
            ),
          ],
        }),
        qualitySizes: {
          status: "succeeded",
          outcomes: [],
          items: sizes(SONARR_SIZES, 0),
        },
        mediaManagement: {
          status: "succeeded",
          settings: {
            action: "unchanged",
            propersAndRepacks: planned("doNotPrefer", "doNotPrefer", false),
          },
        },
      },
    },
  ],
}

/** The page's view of the instance `name` in `results`, for the stories of its parts. */
export function instanceView(
  name: string,
  results = PARTIAL_RESULTS,
  job = finishedJob(results)
) {
  const found = finishedView(job, results).instances.find(
    (i) => i.name === name
  )
  if (!found) throw new Error(`No sample instance named ${name}`)
  return found
}

/** The page's view of the resource type `key` of the instance `name`. */
export function resourceTypeView(name: string, key: ResourceTypeKey) {
  const found = instanceView(name).resourceTypes.find((r) => r.key === key)
  if (!found) throw new Error(`${name} has no sample ${key}`)
  return found
}

/** A `beforeEach` that answers the job request with `job` and its results with `results`. */
export const serving = (
  job: GetSyncJobResponse,
  results?: SyncJobResultsResponse
) =>
  answering(
    http.get(JOB, () => HttpResponse.json(job)),
    http.get(RESULTS, () =>
      results
        ? HttpResponse.json(results)
        : problem(409, { title: "Conflict", problems: [] })
    )
  )

/** The sync runs at the first job request and has finished with `PARTIAL_RESULTS` by the next. */
export const runningThenFinished = answering(
  http.get(JOB, () => HttpResponse.json(RUNNING_JOB), { once: true }),
  http.get(JOB, () => HttpResponse.json(finishedJob(PARTIAL_RESULTS))),
  http.get(RESULTS, () => HttpResponse.json(PARTIAL_RESULTS))
)

/** The job request never answers. */
export const loadingJob = answering(http.get(JOB, never))

/** The server does not have the job. */
export const jobGone = answering(
  http.get(JOB, () => problem(404, { title: "Not Found", problems: [] }))
)

/** A reverse proxy answers the job request with its own HTML 404 page. */
export const jobAnsweredByProxy = answering(
  http.get(JOB, () =>
    HttpResponse.html("<html><body>404 Not Found</body></html>", {
      status: 404,
    })
  )
)

/** The job request cannot reach the server once; Try again then loads the sync. */
export const jobUnreachableOnce = answering(
  http.get(JOB, () => HttpResponse.error(), { once: true })
)

/** The job finished, but its results request fails once with a server error. */
export const resultsFailOnce = answering(
  http.get(
    RESULTS,
    () => problem(500, { title: "Server Error", problems: [] }),
    {
      once: true,
    }
  )
)
