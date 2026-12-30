import type { GuideCustomFormat } from "@/lib/guide-config"

/** How a custom format gets into a profile. */
export type Source =
  | { kind: "individual" }
  | { kind: "group"; name: string }
  | { kind: "guideProfile" }

/** A profile that uses a custom format, and each way the custom format gets into it. */
export type ProfileUse = {
  profile: string
  /** The address of the Custom Formats part of the profile's page. */
  href: string
  sources: Source[]
}

/** `name` is the ID of one that the guide does not have. */
export type UsedFormat = {
  id: string
  name: string
  usedBy: ProfileUse[]
  /** Why syncs skip it, as a `SkipBadge` takes it. */
  skipReason?: string
}

export type CustomFormatsConfig = {
  /** IDs of the custom formats that sync although no profile uses them. */
  unused: string[]
  deleteOld: boolean
}

/** Everything the page shows; only `config` is what the page saves. */
export type CustomFormatsView = {
  config: CustomFormatsConfig
  used: UsedFormat[]
  guide: GuideCustomFormat[]
}

export const formatField = (id: string) => `format:${id}`

/** Names that a search can match; `more` counts the ones left out to keep the line short. */
export type Names = { shown: string[]; more: number }

/**
 * One way a custom format comes in. The label is the page's own words, so a search never matches
 * or highlights it.
 */
export type SourcePart = { label: string; names?: Names }

const INDIVIDUAL: SourcePart = { label: "Added individually" }

const named = (label: string, { shown, more }: Names): SourcePart[] => {
  if (shown.length === 0) return []
  const one = shown.length + more === 1
  return [{ label: one ? label : `${label}s`, names: { shown, more } }]
}

const groupNames = (sources: Source[]) =>
  sources.flatMap((s) => (s.kind === "group" ? [s.name] : []))

const has = (sources: Source[], kind: Source["kind"]) =>
  sources.some((s) => s.kind === kind)

/** How a custom format gets into one profile, which is already named beside it. */
export const profileParts = (sources: Source[]): SourcePart[] => [
  ...named("Group", { shown: groupNames(sources), more: 0 }),
  ...(has(sources, "guideProfile")
    ? [{ label: "From the guide-backed profile" }]
    : []),
  ...(has(sources, "individual") ? [INDIVIDUAL] : []),
]

/** Every custom format in the instance, in the order of their names. */
export function instanceFormats(
  view: CustomFormatsView,
  { unused }: CustomFormatsConfig
): UsedFormat[] {
  const added = unused.map((id) => ({
    id,
    name: view.guide.find((f) => f.id === id)?.name ?? id,
    usedBy: [],
  }))
  return [...view.used, ...added].sort((a, b) => a.name.localeCompare(b.name))
}

const includes = (text: string, term: string) =>
  text.toLowerCase().includes(term.trim().toLowerCase())

/** The groups that bring a custom format, and the guide-backed profiles that do so themselves. */
const sourceNames = ({ usedBy }: UsedFormat) => ({
  groups: usedBy.flatMap((use) => groupNames(use.sources)),
  profiles: usedBy
    .filter((use) => has(use.sources, "guideProfile"))
    .map((use) => use.profile),
})

/** Whether a search finds a custom format: by its name, its groups, or the profiles that use it. */
export const matches = (format: UsedFormat, term: string) =>
  [
    format.name,
    ...sourceNames(format).groups,
    ...format.usedBy.map((use) => use.profile),
  ].some((name) => includes(name, term))

const MOST_NAMES = 2

/** Each name once, cut when there are many, with the ones the search found first. */
function shortList(names: string[], term: string): Names {
  const found = (name: string) => Number(includes(name, term))
  const all = [...new Set(names)].sort((a, b) => found(b) - found(a))
  return {
    shown: all.slice(0, MOST_NAMES),
    more: Math.max(0, all.length - MOST_NAMES),
  }
}

/** Where a custom format comes from in the whole instance. */
export function instanceParts(format: UsedFormat, term: string): SourcePart[] {
  if (format.usedBy.length === 0) return [{ label: "Unused" }]
  const { groups, profiles } = sourceNames(format)
  const individual = format.usedBy.some((u) => has(u.sources, "individual"))
  return [
    ...named("Group", shortList(groups, term)),
    ...named("Profile", shortList(profiles, term)),
    ...(individual ? [INDIVIDUAL] : []),
  ]
}

/** The profiles a search found, when nothing else in the row shows why the row is a result. */
export function foundProfiles(format: UsedFormat, term: string) {
  const { groups, profiles } = sourceNames(format)
  const shown = [format.name, ...groups, ...profiles]
  if (shown.some((name) => includes(name, term))) return undefined
  const names = format.usedBy.map((use) => use.profile)
  return shortList(
    names.filter((name) => includes(name, term)),
    term
  )
}
