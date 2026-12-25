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

export type UsedFormat = { id: string; name: string; usedBy: ProfileUse[] }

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

const INDIVIDUAL = "Added individually"

/** One profile's sources in words; the profile is already named beside them. */
export const sourceText = (source: Source) => {
  if (source.kind === "individual") return INDIVIDUAL
  return source.kind === "group" ? source.name : "From the guide-backed profile"
}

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

/** Whether a search finds a custom format: by its name, its groups, or the profiles that use it. */
export const matches = (format: UsedFormat, term: string) =>
  [
    format.name,
    ...format.usedBy.flatMap((use) => [
      use.profile,
      ...use.sources.map((s) => (s.kind === "group" ? s.name : "")),
    ]),
  ].some((text) => includes(text, term))

const MOST_NAMES = 2

function shortList(names: string[]) {
  const more = names.length - MOST_NAMES
  const shown = names.slice(0, MOST_NAMES).join(", ")
  return more > 0 ? `${shown}, and ${more} more` : shown
}

/**
 * Where a custom format comes from in the whole instance: each group and guide profile once, by
 * name. A long line is cut, with the sources the search found first, so a match shows why.
 */
export function sourcesLine({ usedBy }: UsedFormat, term: string) {
  if (usedBy.length === 0) return "Unused"
  const names = new Set(
    usedBy.flatMap((use) =>
      use.sources.map((s) =>
        s.kind === "guideProfile" ? use.profile : sourceText(s)
      )
    )
  )
  const found = (name: string) => Number(term !== "" && includes(name, term))
  return shortList([...names].sort((a, b) => found(b) - found(a)))
}

/** The profiles a search found, when nothing else in the row shows why the row is a result. */
export function foundProfiles(format: UsedFormat, term: string) {
  const shown = [format.name, sourcesLine(format, term)]
  if (shown.some((text) => includes(text, term))) return undefined
  const names = format.usedBy.map((use) => use.profile)
  return `Used by ${shortList(names.filter((name) => includes(name, term)))}`
}
