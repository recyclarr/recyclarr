import type {
  InstanceQualitySizesResponse,
  QualitySizesReferenceResponse,
  SizeValueResponse,
} from "@/api/generated/recyclarr"
import type { SaveProblem } from "@/hooks/use-config-form"

export const SIZE_COLUMNS = ["min", "preferred", "max"] as const
export type SizeColumn = (typeof SIZE_COLUMNS)[number]

/** The guide's sizes for one quality, in MB per minute; `null` is unlimited. */
export type GuideSize = {
  quality: string
  min: number
  preferred: number | null
  max: number | null
}

export const SIZE_COLUMN_NAMES: Record<SizeColumn, string> = {
  min: "Min",
  preferred: "Preferred",
  max: "Max",
}

/** One size a sync sets and the guide's, in MB per minute; `null` is unlimited. */
type SizeInUse = { value: number | null; guideValue: number | null }

/**
 * Quality sizes as a sync uses them. `name` is the guide's, such as "movie", also when the user
 * changed some values. Sizes that the guide does not have hold no qualities, and `skipReason` says
 * why syncs skip them, as a `SkipBadge` takes it. So does the one of a single quality.
 */
export type SizesInUse = {
  name: string
  preferredRatio?: number
  skipReason?: string
  qualities: ({ name: string; skipReason?: string } & Record<
    SizeColumn,
    SizeInUse
  >)[]
}

const sizeInUse = (size: SizeValueResponse): SizeInUse => ({
  value: size.value ?? null,
  guideValue: size.guideValue ?? null,
})

/**
 * The sizes that a part of the configuration refers to. The server's list of sizes is a request of
 * its own, so it can lack a set that a change has just added; only the name shows until it reloads.
 */
export function sizesInUse(
  { id, name }: QualitySizesReferenceResponse,
  list: InstanceQualitySizesResponse[]
): SizesInUse {
  const found = list.find((sizes) => sizes.id === id)
  if (!found) return { name, qualities: [] }
  return {
    name: found.name,
    preferredRatio: found.preferredRatio ?? undefined,
    skipReason: found.skipReason ?? undefined,
    qualities: found.qualities.map((quality) => ({
      name: quality.name,
      skipReason: quality.skipReason ?? undefined,
      min: sizeInUse(quality.min),
      preferred: sizeInUse(quality.preferred),
      max: sizeInUse(quality.max),
    })),
  }
}

/** One set of guide sizes, such as "movie". */
export type SizeType = { type: string; sizes: GuideSize[] }

/**
 * Quality sizes as the user edits them. Without a `type`, Recyclarr leaves the sizes alone.
 * `changes` holds only the values that replace the guide's, as typed; "unlimited" is a value, and
 * so is an empty text while the user types. An empty `ratio` keeps the preferred sizes.
 */
export type SizesConfig = {
  type?: string
  ratio: string
  changes: Record<string, Partial<Record<SizeColumn, string>>>
}

export const NO_SIZES: SizesConfig = { ratio: "", changes: {} }

export const UNLIMITED = "Unlimited"

export const sizeField = (quality: string, column: SizeColumn) =>
  `sizes:${quality}:${column}`
export const RATIO_FIELD = "sizes:ratio"

/** `NaN` when the text is not a size. */
function parseSize(text: string) {
  const trimmed = text.trim()
  if (!trimmed || trimmed.toLowerCase() === "unlimited") return Infinity
  const size = Number(trimmed)
  return size >= 0 ? size : NaN
}

function parseRatio(text: string) {
  if (!text.trim()) return undefined
  const ratio = Number(text)
  return ratio >= 0 && ratio <= 1 ? ratio : NaN
}

export const sizeText = (size: number | null) =>
  size === null || size === Infinity ? UNLIMITED : String(size)

export const sizeTypeOf = (types: SizeType[], config: SizesConfig) =>
  types.find((t) => t.type === config.type)

/** A valid ratio replaces every preferred size, the user's own included. */
export const ratioApplies = (config: SizesConfig) =>
  Number.isFinite(parseRatio(config.ratio))

/**
 * The texts of one quality's sizes in effect. With a ratio, sync places the preferred size
 * between the minimum and the maximum, which counts as at most `preferredLimit`.
 */
export function effectiveSizes(
  guide: GuideSize,
  config: SizesConfig,
  preferredLimit: number
): Record<SizeColumn, string> {
  const changed = config.changes[guide.quality]
  const min = changed?.min ?? sizeText(guide.min)
  const max = changed?.max ?? sizeText(guide.max)
  const ratio = parseRatio(config.ratio)
  if (ratio === undefined || Number.isNaN(ratio)) {
    return {
      min,
      max,
      preferred: changed?.preferred ?? sizeText(guide.preferred),
    }
  }
  const low = parseSize(min)
  const high = Math.min(parseSize(max), preferredLimit)
  const preferred = Math.round((low + (high - low) * ratio) * 10) / 10
  return {
    min,
    max,
    preferred: Number.isNaN(preferred) ? "" : String(preferred),
  }
}

/** The config with one value changed; a value equal to the guide's is not a change. */
export function withSize(
  config: SizesConfig,
  guide: GuideSize,
  column: SizeColumn,
  text: string
): SizesConfig {
  const { [guide.quality]: current, ...others } = config.changes
  const row = { ...current }
  if (text && parseSize(text) === (guide[column] ?? Infinity))
    delete row[column]
  else row[column] = text
  if (Object.keys(row).length === 0) return { ...config, changes: others }
  return { ...config, changes: { ...config.changes, [guide.quality]: row } }
}

/** The config with one quality's sizes back at the guide's. */
export function withoutChanges(config: SizesConfig, quality: string) {
  const changes = Object.entries(config.changes).filter(
    ([name]) => name !== quality
  )
  return { ...config, changes: Object.fromEntries(changes) }
}

function rowProblem(
  guide: GuideSize,
  config: SizesConfig,
  preferredLimit: number
): SaveProblem | undefined {
  const texts = effectiveSizes(guide, config, preferredLimit)
  const problem = (column: SizeColumn, message: string) => ({
    field: sizeField(guide.quality, column),
    message,
  })
  const [min, preferred, max] = SIZE_COLUMNS.map((c) => parseSize(texts[c]))
  if (!Number.isFinite(min)) return problem("min", "Enter a number")
  if (Number.isNaN(max)) return problem("max", "Enter a number")
  if (ratioApplies(config)) {
    return min > max
      ? problem("min", "Lower the minimum to the maximum or less")
      : undefined
  }
  if (Number.isNaN(preferred)) return problem("preferred", "Enter a number")
  if (min > preferred) {
    return problem("min", "Lower the minimum to the preferred size or less")
  }
  if (preferred > max) {
    return problem(
      "preferred",
      "Lower the preferred size to the maximum or less"
    )
  }
  return undefined
}

/** What keeps the sizes from being saved, at most one problem for each quality. */
export function sizeProblems(
  types: SizeType[],
  config: SizesConfig,
  preferredLimit: number
): SaveProblem[] {
  const type = sizeTypeOf(types, config)
  if (!type) return []
  const ratio = parseRatio(config.ratio)
  return [
    ...(ratio !== undefined && Number.isNaN(ratio)
      ? [{ field: RATIO_FIELD, message: "Enter a number from 0 to 1" }]
      : []),
    ...type.sizes.flatMap((s) => rowProblem(s, config, preferredLimit) ?? []),
  ]
}
