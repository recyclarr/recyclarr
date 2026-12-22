import type {
  SortableEntry,
  SortableMember,
} from "@/components/ui/sortable-group-list"
import type { SaveProblem } from "@/hooks/use-config-form"
import {
  sizeProblems,
  type SizesConfig,
  type SizeType,
} from "@/lib/quality-sizes"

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
  /** IDs of the groups and custom formats that this profile uses. */
  used: string[]
  /** The group members this profile leaves out, as `memberKey`. */
  excluded: string[]
  /** The user's own scores by custom format, wherever the custom format comes from. */
  scores: Record<string, string>
  /** The profile's own sizes, which replace the guide's and the instance's. */
  sizes?: SizesConfig
}

/** The values of the guide profile this one is based on. */
export type GuideProfile = Record<NumberKey, number> & {
  name: string
  language?: string
  qualities: SortableEntry[]
  upgrades: boolean
  untilQuality: string
  scoreSet?: string
}

/** `scores` holds the guide's score for each score set, with the usual one under `default`. */
export type ProfileFormat = {
  id: string
  name: string
  scores: Record<string, number>
}

/** A group in the instance with the custom formats it includes. */
export type ProfileGroup = {
  id: string
  name: string
  formats: (ProfileFormat & { required: boolean })[]
}

/**
 * Where a profile's quality sizes come from. `shared`: every profile uses the instance's.
 * `perProfile`: a profile can have its own; `guideType` is the type its guide profile brings, and
 * without one it uses the instance's sizes. `notice` says what a new service version changed.
 */
export type ProfileSizes =
  | { kind: "shared"; instanceType?: string }
  | {
      kind: "perProfile"
      types: SizeType[]
      preferredLimit: number
      guideType?: string
      instanceSizes: SizesConfig
      notice?: string
    }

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
  groups: ProfileGroup[]
  guideFormats: ProfileFormat[]
  individualFormats: ProfileFormat[]
  sizes: ProfileSizes
}

export const DEFAULT_SCORE_SET = "default"

export const EMPTY_PROFILE: ProfileConfig = {
  othersFirst: false,
  resetOthers: false,
  resetExcept: "",
  resetExceptPatterns: "",
  used: [],
  excluded: [],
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

export const memberKey = (groupId: string, formatId: string) =>
  `${groupId}/${formatId}`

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

/** Whether a custom format gets into the profile in any way. */
export function usesFormat(
  view: ProfileView,
  { used, excluded }: ProfileConfig,
  id: string
) {
  return (
    view.guideFormats.some((f) => f.id === id) ||
    view.individualFormats.some((f) => f.id === id && used.includes(id)) ||
    view.groups.some(
      (group) =>
        used.includes(group.id) &&
        !excluded.includes(memberKey(group.id, id)) &&
        group.formats.some((f) => f.id === id)
    )
  )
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
    ...(view.sizes.kind === "perProfile" && config.sizes
      ? sizeProblems(view.sizes.types, config.sizes, view.sizes.preferredLimit)
      : []),
  ]
}
