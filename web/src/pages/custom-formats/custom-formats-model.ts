import type {
  GuideCustomFormat,
  GuideGroup,
  ProfileRef,
} from "@/lib/guide-config"
import { counted } from "@/lib/guide-config"

/** A custom format the user added by itself, and the profiles that use it; none is allowed. */
export type FormatUse = { id: string; profiles: string[] }

/**
 * A group in the instance: the profiles that use it and the custom formats it includes. A group
 * that the guide turns on by default is always listed; without profiles it is off.
 */
export type GroupUse = { id: string; profiles: string[]; included: string[] }

export type CustomFormatsConfig = {
  formats: FormatUse[]
  groups: GroupUse[]
  deleteOld: boolean
}

/** Scores and exclusions a profile sets for one custom format or group. */
export type Customization = {
  itemId: string
  profileId: string
  scores: number
  exclusions: number
}

/** Everything the page shows; only `config` is what the page saves. */
export type CustomFormatsView = {
  config: CustomFormatsConfig
  profiles: ProfileRef[]
  guide: { customFormats: GuideCustomFormat[]; groups: GuideGroup[] }
  /** The names of the custom formats that each guide profile brings. */
  byProfile: { profile: ProfileRef; customFormats: string[] }[]
  customizations: Customization[]
}

export const formatField = (id: string) => `format:${id}`
export const groupField = (id: string) => `group:${id}`

/** What a profile loses when it stops using an item, such as "Removes 2 custom scores". */
export function lossWarning(
  customizations: Customization[],
  itemId: string,
  profileId: string
) {
  const found = customizations.find(
    (c) => c.itemId === itemId && c.profileId === profileId
  )
  if (!found) return undefined
  const parts = [
    ...(found.scores > 0 ? [counted(found.scores, "custom score")] : []),
    ...(found.exclusions > 0 ? [counted(found.exclusions, "exclusion")] : []),
  ]
  return parts.length > 0 ? `Removes ${parts.join(" and ")}` : undefined
}

/** The items with `next` in place of the one with its ID. */
export const replaced = <T extends { id: string }>(items: T[], next: T) =>
  items.map((item) => (item.id === next.id ? next : item))

/** A group as the user adds it: with the custom formats the guide includes. */
export const addedGroup = (
  group: GuideGroup,
  profiles: string[]
): GroupUse => ({
  id: group.id,
  profiles,
  included: group.members.filter((m) => m.onByDefault).map((m) => m.id),
})
