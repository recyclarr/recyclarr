// Guide items and the instance's own profiles, as the configuration pages show them. Sample data
// fills these types until the server returns them (REC-249, REC-250).

export type ProfileRef = { id: string; name: string }

export type GuideCustomFormat = { id: string; name: string; category?: string }

/**
 * A custom format in a group. A `required` one always comes with the group. `onByDefault` is
 * whether it is included until the user leaves it out.
 */
export type GroupMember = {
  id: string
  name: string
  required: boolean
  onByDefault: boolean
}

/**
 * A guide group. One that is `onByDefault` applies without being added. `suggestedProfiles` are
 * the instance's profiles that the guide means it for.
 */
export type GuideGroup = {
  id: string
  name: string
  onByDefault: boolean
  members: GroupMember[]
  suggestedProfiles: string[]
}

/** Splits a guide name such as "[Audio] Audio Formats" into its category and the rest. */
export function splitGuideName(name: string) {
  const match = /^\[(?<category>[^\]]+)\]\s*(?<rest>.+)$/.exec(name)
  return {
    category: match?.groups?.category,
    name: match?.groups?.rest ?? name,
  }
}

/** A count with its noun, such as "1 profile" or "3 profiles". */
export const counted = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`

/** What a profile loses when it stops using an item, such as "Removes 2 custom scores". */
export function lossText(scores: number, exclusions: number) {
  const parts = [
    ...(scores > 0 ? [counted(scores, "custom score")] : []),
    ...(exclusions > 0 ? [counted(exclusions, "exclusion")] : []),
  ]
  return parts.length > 0 ? `Removes ${parts.join(" and ")}` : undefined
}

/** `ids` with one turned on or off, in the order of `all`, so undoing a change restores the list. */
export function toggled(
  all: { id: string }[],
  ids: string[],
  id: string,
  on: boolean
) {
  return all
    .map((item) => item.id)
    .filter((i) => (i === id ? on : ids.includes(i)))
}
