import type { Retry } from "@/components/config-page"
import type {
  SortableEntry,
  SortableMember,
} from "@/components/ui/sortable-group-list"
import type { SaveProblem } from "@/hooks/use-config-form"
import type { SizesInUse } from "@/lib/quality-sizes"

/** The numbers a profile sets, held as typed. */
export type NumberKey = "untilScore" | "minUpgradeScore" | "minScore"

/**
 * A profile as the user edits it. An absent setting has the guide's value, or, in a profile that is
 * not from the guide, stays as Sonarr or Radarr has it.
 */
export type ProfileConfig = Partial<Record<NumberKey, string>> & {
  name?: string
  language?: string
  /** The whole list once the user changed any of it; see `shownQualities`. */
  qualities?: SortableEntry[]
  /** Puts the qualities that the list does not hold before it instead of after it. */
  othersFirst: boolean
  upgrades?: boolean
  untilQuality?: string
  scoreSet?: string
  resetOthers: boolean
  /** Names, one per line. */
  resetExcept: string
  /** Regular expressions, one per line. */
  resetExceptPatterns: string
  /** IDs of the custom formats added individually. */
  formats: string[]
  groups: GroupChoice[]
  /**
   * The user's own scores by custom format, wherever the custom format comes from. The score of one
   * that is off in its group has no effect; it stays for when the user turns it on again.
   */
  scores: Record<string, string>
}

/** A group this profile uses. `included` holds the members that are on, without the required ones. */
export type GroupChoice = { id: string; included: string[] }

/**
 * The values of the guide profile this one is based on. One that the guide does not have has its ID
 * as its name, and no values.
 */
export type GuideProfile = Partial<Record<NumberKey, number>> & {
  name: string
  language?: string
  qualities: SortableEntry[]
  upgrades?: boolean
  untilQuality?: string
  scoreSet?: string
}

/** `scores` holds the guide's score for each score set, with the usual one under `default`. */
export type ProfileFormat = {
  id: string
  name: string
  scores: Record<string, number>
  /** Why syncs skip it, as a `SkipBadge` takes it. */
  skipReason?: string
}

/** Whether another profile uses the item, or it is in the instance unused. */
type InInstance = { inInstance?: boolean }

/**
 * A guide group. A `required` custom format always comes with it; the guide turns on the ones that
 * are `onByDefault` until the user changes them. `suggested` groups are the ones the guide means
 * for this profile.
 */
export type ProfileGroup = InInstance & {
  id: string
  name: string
  formats: (ProfileFormat & { required: boolean; onByDefault: boolean })[]
  suggested?: boolean
}

/** A guide custom format that can be added individually. */
export type SingleFormat = ProfileFormat & InInstance & { category?: string }

/**
 * The quality sizes of a profile and what sets them: `profile` itself, its `guideProfile`, or the
 * instance's `default`. `skipReason` says why syncs do not use the sizes that the profile asks for,
 * as a `SkipBadge` takes it; `inUse` is then absent when the profile has no others. `unknown`: only
 * a connection to the service tells which sizes apply, and there is none.
 */
export type ProfileSizes =
  | {
      state: "known"
      source?: string
      inUse?: SizesInUse
      skipReason?: string
    }
  | ({ state: "unknown" } & Retry)

/** Everything the page shows; only `config` is what the page saves. */
export type ProfileView = {
  config: ProfileConfig
  /** Absent for a profile that is not from the guide. */
  guide?: GuideProfile
  takenNames: string[]
  /** Absent for a YAML instance that never connected. */
  serviceQualities?: string[]
  /** Absent when the service's profiles have no language. */
  languages?: string[]
  scoreSets: string[]
  /** Every group and custom format of the guide, used by this profile or not. */
  groups: ProfileGroup[]
  formats: SingleFormat[]
  /** What the guide profile brings. */
  guideFormats: ProfileFormat[]
  /** Absent when Recyclarr leaves the profile's sizes alone. */
  sizes?: ProfileSizes
}

export const DEFAULT_SCORE_SET = "default"

export const EMPTY_PROFILE: ProfileConfig = {
  othersFirst: false,
  resetOthers: false,
  resetExcept: "",
  resetExceptPatterns: "",
  formats: [],
  groups: [],
  scores: {},
}

export const PARTS = [
  { key: "general", name: "General" },
  { key: "qualities", name: "Qualities" },
  { key: "upgrades", name: "Upgrades" },
  { key: "formats", name: "Custom Formats" },
  { key: "sizes", name: "Quality Sizes" },
] as const
export type PartKey = (typeof PARTS)[number]["key"]

/** The part that holds a setting: a field's name starts with it. */
export const partOf = (field: string) =>
  PARTS.find((p) => field.startsWith(`${p.key}:`))?.key

export const NAME_FIELD = "general:name"
export const QUALITIES_FIELD = "qualities:list"
export const UNTIL_QUALITY_FIELD = "upgrades:untilQuality"
export const EXCEPT_FIELD = "formats:resetExcept"
/** Only the server checks patterns: .NET reads some that the browser refuses, such as `(?i)`. */
export const PATTERNS_FIELD = "formats:resetExceptPatterns"
export const NUMBER_FIELDS: Record<NumberKey, string> = {
  untilScore: "upgrades:untilScore",
  minUpgradeScore: "upgrades:minUpgradeScore",
  minScore: "formats:minScore",
}
export const scoreField = (formatId: string) => `formats:score:${formatId}`
export const formatField = (formatId: string) => `formats:single:${formatId}`
export const groupField = (groupId: string) => `formats:group:${groupId}`

export const profileName = ({ config, guide }: ProfileView) =>
  config.name ?? guide?.name ?? ""

// Qualities

const isEntryOf = (entry: SortableEntry, names: ReadonlySet<string>) =>
  !entry.members && names.has(entry.name)

/** The service's qualities that a list does not hold, in the service's order and turned off. */
function otherQualities(listed: SortableEntry[], service: string[]) {
  const names = new Set(
    listed.flatMap((e) => (e.members ?? [e]).map((m) => m.name))
  )
  return service
    .filter((name) => !names.has(name))
    .map((name): SortableEntry => ({ id: name, name, enabled: false }))
}

/** Whole lists compare by this: marks depend on the service, not on the user. */
const withoutMarks = (items: SortableEntry[]): SortableEntry[] =>
  items.map(({ id, name, enabled, members }) => ({
    id,
    name,
    enabled,
    ...(members && {
      members: members.map((m) => ({ id: m.id, name: m.name })),
    }),
  }))

const listedQualities = (view: ProfileView, config: ProfileConfig) =>
  config.qualities ?? view.guide?.qualities ?? []

/**
 * The quality list as sync builds it: the qualities the user or the guide lists, then the service's
 * others, turned off, or those first. `mark` goes on each listed quality the service lacks.
 */
export function shownQualities(
  view: ProfileView,
  config: ProfileConfig,
  mark: string
): SortableEntry[] {
  const listed = listedQualities(view, config)
  const service = view.serviceQualities
  if (!service) return listed
  const marked = <T extends SortableMember>(item: T): T =>
    service.includes(item.name) ? item : { ...item, mark }
  const items = listed.map((entry) =>
    entry.members
      ? { ...entry, members: entry.members.map(marked) }
      : marked(entry)
  )
  const others = otherQualities(listed, service)
  return config.othersFirst ? [...others, ...items] : [...items, ...others]
}

/**
 * The config after the user changed the shown list to `next`. Others the user left alone stay out
 * of the stored list, so `othersFirst` still moves them: those at the list's end, or its start,
 * that are off and in the service's order. A list equal to the guide's is the guide's again.
 */
export function withQualities(
  view: ProfileView,
  config: ProfileConfig,
  next: SortableEntry[]
): ProfileConfig {
  const service = view.serviceQualities ?? []
  const others = new Set(
    otherQualities(listedQualities(view, config), service).map((e) => e.name)
  )
  const step = config.othersFirst ? 1 : -1
  let at = config.othersFirst ? 0 : next.length - 1
  let last: number | undefined
  for (; at >= 0 && at < next.length; at += step) {
    const entry = next[at]
    const place = service.indexOf(entry.name)
    if (entry.enabled || !isEntryOf(entry, others)) break
    if (last !== undefined && (place - last) * step < 0) break
    last = place
  }
  const qualities = withoutMarks(
    config.othersFirst ? next.slice(at) : next.slice(0, at + 1)
  )
  const isGuides =
    view.guide &&
    JSON.stringify(qualities) ===
      JSON.stringify(withoutMarks(view.guide.qualities))
  return { ...config, qualities: isGuides ? undefined : qualities }
}

/** The names of listed qualities that the service does not have. */
export function missingQualities(view: ProfileView, config: ProfileConfig) {
  const service = view.serviceQualities
  if (!service) return []
  return listedQualities(view, config)
    .flatMap((e) => e.members ?? [e])
    .map((q) => q.name)
    .filter((name) => !service.includes(name))
}

/** The qualities and groups where upgrades can stop: the ones that are on. */
export const upgradeTargets = (view: ProfileView, config: ProfileConfig) =>
  listedQualities(view, config)
    .filter((e) => e.enabled)
    .map((e) => e.name)

// Scores

/** The guide's score for a custom format, or undefined when the guide gives it none. */
export function guideScore(
  view: ProfileView,
  config: ProfileConfig,
  format: ProfileFormat
): number | undefined {
  const set = config.scoreSet ?? view.guide?.scoreSet ?? DEFAULT_SCORE_SET
  return format.scores[set] ?? format.scores[DEFAULT_SCORE_SET]
}

// Custom formats

/** The members of a group that the guide turns on and the user can turn off. */
export const guideChoice = (group: ProfileGroup) =>
  group.formats.filter((f) => f.onByDefault && !f.required).map((f) => f.id)

/** The names of the groups through which a custom format gets into the profile. */
export const groupsWith = (
  view: ProfileView,
  config: ProfileConfig,
  id: string
) =>
  view.groups
    .filter((group) => {
      const choice = config.groups.find((c) => c.id === group.id)
      const member = group.formats.find((f) => f.id === id)
      return (
        choice && member && (member.required || choice.included.includes(id))
      )
    })
    .map((group) => group.name)

/** Whether a custom format gets into the profile in any way. */
export const usesFormat = (
  view: ProfileView,
  config: ProfileConfig,
  id: string
) =>
  view.guideFormats.some((f) => f.id === id) ||
  config.formats.includes(id) ||
  groupsWith(view, config, id).length > 0

/** `config` with groups added as the guide has them, whatever other profiles changed. */
export const withGroups = (
  view: ProfileView,
  config: ProfileConfig,
  ids: string[]
): ProfileConfig => ({
  ...config,
  // The guide's order, so removing a group and adding it again changes nothing
  groups: view.groups.flatMap((group) => {
    const current = config.groups.find((c) => c.id === group.id)
    if (current) return [current]
    return ids.includes(group.id)
      ? [{ id: group.id, included: guideChoice(group) }]
      : []
  }),
})

/** `config` without a group or an individual custom format, and without the scores nothing uses. */
export function without(
  view: ProfileView,
  config: ProfileConfig,
  id: string
): ProfileConfig {
  const next = {
    ...config,
    formats: config.formats.filter((f) => f !== id),
    groups: config.groups.filter((g) => g.id !== id),
  }
  const group = view.groups.find((g) => g.id === id)
  const removed = [id, ...(group?.formats.map((f) => f.id) ?? [])]
  const lost = (format: string) =>
    removed.includes(format) && !usesFormat(view, next, format)
  return {
    ...next,
    scores: Object.fromEntries(
      Object.entries(config.scores).filter(([format]) => !lost(format))
    ),
  }
}

// Checks

const isWhole = (text: string) => /^[+-]?\d+$/.test(text.trim())

function nameProblem(view: ProfileView, config: ProfileConfig) {
  const name = profileName({ ...view, config }).trim()
  if (!name) return "Enter a name"
  const taken = view.takenNames.some(
    (n) => n.toLowerCase() === name.toLowerCase()
  )
  return taken ? "Already used" : undefined
}

function qualitiesProblem(view: ProfileView, config: ProfileConfig) {
  // The user did not cause a problem in the guide's own list, so that is only a warning
  if (!config.qualities) return undefined
  const missing = missingQualities(view, config)
  if (missing.length > 0) return `Remove or replace ${missing.join(", ")}`
  return config.qualities.some((q) => q.enabled)
    ? undefined
    : "Turn on at least one quality"
}

function untilQualityProblem(view: ProfileView, config: ProfileConfig) {
  if (!(config.upgrades ?? view.guide?.upgrades)) return undefined
  const targets = upgradeTargets(view, config)
  if (targets.length === 0) return undefined
  const until = config.untilQuality ?? view.guide?.untilQuality
  if (!until) return "Pick a quality"
  return targets.includes(until)
    ? undefined
    : `Pick a quality that is on; ${until} is not`
}

/** What keeps the profile from being saved, in the order of the page's parts. */
export function profileProblems(
  view: ProfileView,
  config: ProfileConfig
): SaveProblem[] {
  const problem = (field: string, message?: string) =>
    message ? [{ field, message }] : []
  const numbers = (keys: NumberKey[]) =>
    keys.flatMap((key) => {
      const text = config[key]
      const wrong = text && !isWhole(text)
      return problem(
        NUMBER_FIELDS[key],
        wrong ? "Enter a whole number" : undefined
      )
    })
  return [
    ...problem(NAME_FIELD, nameProblem(view, config)),
    ...problem(QUALITIES_FIELD, qualitiesProblem(view, config)),
    ...problem(UNTIL_QUALITY_FIELD, untilQualityProblem(view, config)),
    ...numbers(["untilScore", "minUpgradeScore", "minScore"]),
    ...Object.entries(config.scores).flatMap(([id, text]) =>
      problem(
        scoreField(id),
        // The score of a custom format that is off has no field to correct it in
        text && !isWhole(text) && usesFormat(view, config, id)
          ? "Enter a whole number"
          : undefined
      )
    ),
  ]
}
