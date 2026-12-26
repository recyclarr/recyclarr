import type {
  BlockingPipeline,
  GetSyncJobResponse,
  InstanceSnapshotResponse,
  OutcomeCountsResponse,
  OutcomeResponse,
  OutcomeSeverity,
  PipelineStatus,
  RadarrQualityProfileItemResponse,
  ResourceAction,
  SonarrQualityProfileItemResponse,
  SyncInstanceResultsResponse,
  SyncJobResultsResponse,
} from "@/api/generated/recyclarr"

import type { AlertList } from "@/components/message-alert"
import type { SyncResultKind } from "@/components/sync-result-badge"
import {
  FAILURE_REASONS,
  faultReason,
  SERVICE_NAMES,
} from "@/lib/instance-display"
import { addOutcomes, countOutcomes, NO_OUTCOMES } from "@/lib/outcome-severity"
import {
  BLOCKING_RESOURCE_TYPES,
  RESOURCE_TYPES,
  type ResourceTypeKey,
} from "@/lib/resource-types"

import { groupOutcomes, type OutcomePlace } from "./outcome-groups"

/**
 * One problem the sync reported, with the item it is about when it names one. A problem with a
 * `list` stands for `count` outcomes of one code; its message says how many, and the list names
 * each one.
 */
export type ResultProblem = {
  severity: OutcomeSeverity
  subject?: string
  message: string
  list?: AlertList
  count?: number
}

/**
 * How many outcomes `problems` stand for: a grouped line counts each of its outcomes, so counts
 * match the server's at every level (ADR-016).
 */
export const problemTotal = (problems: ResultProblem[]) =>
  problems.reduce((n, p) => n + (p.count ?? 1), 0)

export type ChangeAction = "created" | "updated" | "deleted"

export const CHANGE_ACTIONS: readonly ChangeAction[] = [
  "created",
  "updated",
  "deleted",
]

/** One changed item; `detail` names what changed inside it, such as a profile's scores. */
export type Change = { action: ChangeAction; name: string; detail?: string }

export type ResourceTypeView = {
  key: ResourceTypeKey
  title: string
  kind: Extract<SyncResultKind, "succeeded" | "partial" | "failed" | "skipped">
  problems: ResultProblem[]
  /** Why a skipped resource type did not run: "Skipped because Custom Formats did not sync." */
  skippedBecause?: string
  /** Changed items, ordered created, updated, deleted. */
  changes: Change[]
  /** Items that already matched. */
  unchanged: number
}

export type InstanceResultView = {
  name: string
  /** "Sonarr" or "Radarr"; unknown for an instance the sync never reached. */
  service?: string
  kind: SyncResultKind
  /** How many items the sync changed; absent when the job record is all the page has. */
  line?: string
  /** Problems about the whole instance, shown above its resource types. */
  problems: ResultProblem[]
  resourceTypes: ResourceTypeView[]
  /** The outcomes the server reported for the instance; absent until it has results. */
  outcomes?: OutcomeCountsResponse
  /**
   * Set for an instance with no results in a sync that ended: the sync stopped `before` reaching
   * it or `during` it.
   */
  stopped?: "before" | "during"
}

/**
 * What the page shows for one sync. `preview` syncs change nothing, so their changes read as
 * what the sync would do.
 */
export type SyncResultsView = {
  running: boolean
  /** How the whole sync went; absent while it waits or runs. */
  result?: SyncJobResultsResponse["status"]
  when: { label: "Started" | "Finished"; at?: string }
  /** What started the sync, as a phrase such as "started by schedule". */
  startedBy: string
  preview: boolean
  /**
   * Set when the sync stopped before it finished: an unexpected error, whose server log
   * `reference` it carries, or a server stop, which has none.
   */
  stoppedEarly?: { reference?: string }
  instances: InstanceResultView[]
  /** The outcomes of every instance together; absent while the sync waits or runs. */
  outcomes?: OutcomeCountsResponse
}

const ACTION_WORDS: Record<
  ChangeAction,
  { done: string; verb: string; noun: string }
> = {
  created: { done: "Created", verb: "create", noun: "created" },
  updated: { done: "Updated", verb: "update", noun: "updated" },
  deleted: { done: "Deleted", verb: "delete", noun: "deleted" },
}

/** The heading of a group of changes: "Created", or "Would create" for a preview. */
export const actionLabel = (action: ChangeAction, preview: boolean) =>
  preview ? `Would ${ACTION_WORDS[action].verb}` : ACTION_WORDS[action].done

/** A count of changes: "6 created", or "Would create 6" for a preview. */
export const actionCount = (
  action: ChangeAction,
  count: number,
  preview: boolean
) =>
  preview
    ? `Would ${ACTION_WORDS[action].verb} ${count}`
    : `${count} ${ACTION_WORDS[action].noun}`

export const counted = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** The problems of `outcomes`, with many outcomes of one code grouped (`groupOutcomes`). */
const fromOutcomes = (
  outcomes: OutcomeResponse[],
  place: OutcomePlace
): ResultProblem[] =>
  groupOutcomes(outcomes, place).map((g) =>
    "outcome" in g
      ? {
          severity: g.outcome.severity,
          subject: g.outcome.subject?.name ?? undefined,
          message: g.outcome.message,
        }
      : {
          severity: g.severity,
          message: g.summary,
          list: g.list,
          count: g.list.rows.length,
        }
  )

const ACTIONS: Partial<Record<ResourceAction, ChangeAction>> = {
  create: "created",
  update: "updated",
}

type Item = { action: ResourceAction; name: string; detail?: string }

/** Changes of `items` and `deleted` names, ordered by action, and how many items matched. */
function itemChanges(items: Item[], deleted: string[] = []) {
  const changed = items.flatMap((i) => {
    const action = ACTIONS[i.action]
    return action ? [{ action, name: i.name, detail: i.detail }] : []
  })
  const changes: Change[] = [
    ...changed,
    ...deleted.map((name) => ({ action: "deleted" as const, name })),
  ].sort(
    (a, b) =>
      CHANGE_ACTIONS.indexOf(a.action) - CHANGE_ACTIONS.indexOf(b.action)
  )
  return { changes, unchanged: items.length - changed.length }
}

type ProfileItem =
  RadarrQualityProfileItemResponse | SonarrQualityProfileItemResponse

const PROFILE_FIELDS = {
  name: "name",
  upgradeAllowed: "upgrades allowed",
  upgradeUntilQuality: "upgrade until quality",
  upgradeUntilScore: "upgrade until score",
  minimumFormatScore: "minimum score",
  minimumUpgradeFormatScore: "minimum upgrade score",
  qualities: "qualities",
} as const

function profileFieldChanged(
  item: ProfileItem,
  key: keyof typeof PROFILE_FIELDS
) {
  const field = item[key]
  return "changed" in field ? field.changed : field.value.changed
}

/** What a created profile holds, or what changed inside an updated one. */
function profileDetail(item: ProfileItem) {
  if (item.action === "create") {
    const qualities = item.qualities.value.desired?.length ?? 0
    return `${counted(qualities, "quality", "qualities")}, ${counted(item.customFormatScores.length, "score", "scores")}`
  }
  const scores = item.customFormatScores.filter((s) => s.value.changed).length
  const sizes =
    "qualitySizes" in item
      ? item.qualitySizes.filter((s) => s.action === "update").length
      : 0
  const parts = [
    ...(scores > 0 ? [counted(scores, "score", "scores")] : []),
    ...(Object.keys(PROFILE_FIELDS) as (keyof typeof PROFILE_FIELDS)[])
      .filter((key) => profileFieldChanged(item, key))
      .map((key) => PROFILE_FIELDS[key]),
    ...("language" in item && item.language.value.changed ? ["language"] : []),
    ...(sizes > 0 ? [counted(sizes, "size", "sizes")] : []),
  ]
  return parts.length > 0 ? parts.join(", ") : undefined
}

const SETTING_NAMES: Record<string, string> = {
  renameMovies: "Rename movies",
  standardMovieFormat: "Standard movie format",
  movieFolderFormat: "Movie folder format",
  renameEpisodes: "Rename episodes",
  seriesFolderFormat: "Series folder format",
  seasonFolderFormat: "Season folder format",
  standardEpisodeFormat: "Standard episode format",
  dailyEpisodeFormat: "Daily episode format",
  animeEpisodeFormat: "Anime episode format",
  propersAndRepacks: "Propers and repacks",
}

/** Each managed setting is one item: updated when its value changes. */
function settingChanges(settings: object | null | undefined) {
  if (!settings) return itemChanges([])
  const entries: [string, unknown][] = Object.entries(settings)
  const items = entries.flatMap(([key, value]): Item[] =>
    value !== null && typeof value === "object" && "changed" in value
      ? [
          {
            action: value.changed ? "update" : "unchanged",
            name: SETTING_NAMES[key] ?? key,
          },
        ]
      : []
  )
  return itemChanges(items)
}

function resourceTypeChanges(
  key: ResourceTypeKey,
  pipelines: SyncInstanceResultsResponse["pipelines"]
) {
  switch (key) {
    case "customFormats": {
      const p = pipelines.customFormats
      return itemChanges(
        (p?.items ?? []).map((i) => ({
          action: i.action,
          name: i.identity.name,
        })),
        (p?.deletes ?? []).map((d) => d.name)
      )
    }
    case "qualityProfiles": {
      const items: ProfileItem[] = pipelines.qualityProfiles?.items ?? []
      return itemChanges(
        items.map((i) => ({
          action: i.action,
          name: i.identity.name,
          detail: profileDetail(i),
        }))
      )
    }
    case "qualitySizes":
      return itemChanges(
        (pipelines.qualitySizes?.items ?? []).map((i) => ({
          action: i.action,
          name: i.quality,
        }))
      )
    case "naming":
      return settingChanges(pipelines.naming?.settings)
    case "mediaManagement":
      return settingChanges(pipelines.mediaManagement?.settings)
  }
}

type AnyPipeline = {
  status: PipelineStatus
  outcomes?: OutcomeResponse[]
  blockedBy?: BlockingPipeline | null
}

function resourceTypeViews(
  result: SyncInstanceResultsResponse,
  place: OutcomePlace
): ResourceTypeView[] {
  const keys = Object.keys(RESOURCE_TYPES) as ResourceTypeKey[]
  return keys.flatMap((key) => {
    const pipeline: AnyPipeline | null | undefined = result.pipelines[key]
    if (!pipeline) return []
    return [
      {
        key,
        title: RESOURCE_TYPES[key],
        kind: pipeline.status === "blocked" ? "skipped" : pipeline.status,
        problems: fromOutcomes(pipeline.outcomes ?? [], place),
        skippedBecause: skippedBecause(pipeline.blockedBy),
        ...resourceTypeChanges(key, result.pipelines),
      },
    ]
  })
}

/**
 * Why a resource type was skipped because `blocker` failed, which its badge cannot say. It is
 * not an outcome the server reported, so it never counts as a note.
 */
const skippedBecause = (blocker?: BlockingPipeline | null) =>
  blocker
    ? `Skipped because ${RESOURCE_TYPES[BLOCKING_RESOURCE_TYPES[blocker]]} did not sync.`
    : undefined

/** Every outcome of `result`: its planning outcomes and each pipeline's. */
const allOutcomes = (
  result: SyncInstanceResultsResponse
): OutcomeResponse[] => {
  const pipelines: (AnyPipeline | null | undefined)[] = Object.values(
    result.pipelines
  )
  return [
    ...(result.planningOutcomes ?? []),
    ...pipelines.flatMap((p) => p?.outcomes ?? []),
  ]
}

/** How many items the sync changed for the instance; its badge says how the sync went. */
function instanceLine(resourceTypes: ResourceTypeView[]) {
  const changes = resourceTypes.reduce((n, r) => n + r.changes.length, 0)
  return changes > 0 ? counted(changes, "change", "changes") : "No changes"
}

/** Problems about the whole instance: Sonarr or Radarr unusable, an error, or its settings. */
function instanceProblems(
  result: SyncInstanceResultsResponse,
  place: OutcomePlace
) {
  return [
    ...(result.failure
      ? [
          {
            severity: "error" as const,
            message: FAILURE_REASONS[result.failure],
          },
        ]
      : []),
    ...(result.fault
      ? [{ severity: "error" as const, message: faultReason(result.fault) }]
      : []),
    ...fromOutcomes(result.planningOutcomes ?? [], place),
  ]
}

function finishedInstance(
  result: SyncInstanceResultsResponse
): InstanceResultView {
  const place = {
    instance: result.name,
    service: SERVICE_NAMES[result.service],
  }
  const resourceTypes = resourceTypeViews(result, place)
  return {
    name: result.name,
    service: place.service,
    kind: result.status,
    line: instanceLine(resourceTypes),
    problems: instanceProblems(result, place),
    resourceTypes,
    outcomes: countOutcomes(allOutcomes(result)),
  }
}

/**
 * An instance's result from the job record alone. Its badge is all it shows: the server has no
 * results for it until the whole sync ends, and the page's alert says when a sync stopped early.
 */
const PROGRESS: Record<InstanceSnapshotResponse["status"], SyncResultKind> = {
  pending: "waiting",
  running: "syncing",
  succeeded: "succeeded",
  partial: "partial",
  failed: "failed",
  interrupted: "failed",
  notRun: "skipped",
}

const STOPPED: Partial<
  Record<InstanceSnapshotResponse["status"], InstanceResultView["stopped"]>
> = {
  notRun: "before",
  interrupted: "during",
}

const progressInstance = (
  snapshot: InstanceSnapshotResponse
): InstanceResultView => ({
  name: snapshot.name,
  kind: PROGRESS[snapshot.status],
  problems: [],
  resourceTypes: [],
  stopped: STOPPED[snapshot.status],
})

const KIND_ORDER: Record<SyncResultKind, number> = {
  syncing: 0,
  failed: 1,
  partial: 2,
  waiting: 3,
  succeeded: 3,
  skipped: 3,
}

/** The ones that need a look first, then the rest by name. */
const ordered = (instances: InstanceResultView[]) =>
  instances.sort(
    (a, b) =>
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name)
  )

const STARTED_BY: Record<string, string> = {
  Scheduled: "started by schedule",
  Manual: "started manually",
}

const startedBy = (trigger: string) =>
  STARTED_BY[trigger] ?? `started by ${trigger.toLowerCase()}`

/**
 * The page for a sync that waits or runs: each instance's progress, from the job record alone.
 */
export function runningView(job: GetSyncJobResponse): SyncResultsView {
  return {
    running: true,
    when: { label: "Started", at: job.startedAt ?? job.createdAt },
    startedBy: startedBy(job.trigger),
    preview: job.preview,
    instances: ordered(job.progress.map(progressInstance)),
  }
}

/**
 * The page for a finished sync. Instances absent from the results never finished; their job
 * progress says whether the sync stopped before or during them.
 */
export function finishedView(
  job: GetSyncJobResponse,
  results: SyncJobResultsResponse
): SyncResultsView {
  const finished = results.instances.map(finishedInstance)
  const names = new Set(finished.map((i) => i.name.toLowerCase()))
  const unfinished = job.progress
    .filter((p) => !names.has(p.name.toLowerCase()))
    .map(progressInstance)
  return {
    running: false,
    result: results.status,
    when: { label: "Finished", at: job.finishedAt ?? undefined },
    startedBy: startedBy(job.trigger),
    preview: job.preview,
    stoppedEarly:
      results.fault || job.status === "Interrupted"
        ? { reference: results.fault?.reference }
        : undefined,
    instances: ordered([...finished, ...unfinished]),
    outcomes: finished.reduce(
      (n, i) => addOutcomes(n, i.outcomes),
      NO_OUTCOMES
    ),
  }
}
