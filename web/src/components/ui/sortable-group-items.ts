/** `mark` is a short warning about the item, such as "Not in Sonarr". */
export type SortableMember = { id: string; name: string; mark?: string }

/** A top-level item, or a group when it has `members`. A group holds at least two. */
export type SortableEntry = SortableMember & {
  enabled: boolean
  members?: SortableMember[]
}

/** A gap between items: before `index` in a group, or in the top level without `groupId`. */
export type Place = { groupId?: string; index: number }

type Location = { groupId?: string; index: number; item: SortableMember }

export function locate(
  items: SortableEntry[],
  id: string
): Location | undefined {
  for (const [index, entry] of items.entries()) {
    if (entry.id === id) return { index, item: entry }
    const member = entry.members?.findIndex((m) => m.id === id) ?? -1
    if (entry.members && member >= 0) {
      return {
        groupId: entry.id,
        index: member,
        item: entry.members[member],
      }
    }
  }
  return undefined
}

function updateEntry(
  items: SortableEntry[],
  id: string,
  update: (entry: SortableEntry) => SortableEntry
) {
  return items.map((entry) => (entry.id === id ? update(entry) : entry))
}

/** A group left with one member becomes that member. */
function dissolveSmallGroups(items: SortableEntry[]) {
  return items.map((entry) =>
    entry.members?.length === 1
      ? { ...entry.members[0], enabled: entry.enabled }
      : entry
  )
}

/** Moves an item to a place; the same array comes back when that changes nothing. */
export function moveTo(
  items: SortableEntry[],
  id: string,
  place: Place
): SortableEntry[] {
  const from = locate(items, id)
  if (!from) return items

  const sameList = from.groupId === place.groupId
  // The gap moves up by one once the item leaves its spot above it
  const index =
    sameList && from.index < place.index ? place.index - 1 : place.index
  if (sameList && index === from.index) return items

  const oldGroup = items.find((entry) => entry.id === from.groupId)
  const { id: itemId, name, mark } = from.item
  const member: SortableMember = { id: itemId, name, mark }
  // An item that leaves a group keeps the group's on or off state
  const entry: SortableEntry = oldGroup
    ? { ...member, enabled: oldGroup.enabled }
    : items[from.index]

  const without = oldGroup
    ? updateEntry(items, oldGroup.id, (group) => ({
        ...group,
        members: group.members?.filter((m) => m.id !== id),
      }))
    : items.filter((e) => e.id !== id)

  const moved = place.groupId
    ? updateEntry(without, place.groupId, (group) => ({
        ...group,
        members: group.members?.toSpliced(index, 0, member),
      }))
    : without.toSpliced(index, 0, entry)
  return dissolveSmallGroups(moved)
}

function unused(taken: string[], base: string, separator: string) {
  if (!taken.includes(base)) return base
  let number = 2
  while (taken.includes(`${base}${separator}${number}`)) number++
  return `${base}${separator}${number}`
}

/** Joins two neighboring top-level items into a new group, at the place of the first. */
export function createGroup(items: SortableEntry[], firstIndex: number) {
  const pair = items.slice(firstIndex, firstIndex + 2)
  const everything = items.flatMap((entry) => [entry, ...(entry.members ?? [])])
  const group: SortableEntry = {
    id: unused(
      everything.map((i) => i.id),
      "new-group",
      "-"
    ),
    name: unused(
      everything.map((i) => i.name),
      "New group",
      " "
    ),
    enabled: pair.some((entry) => entry.enabled),
    members: pair.map(({ id, name, mark }) => ({ id, name, mark })),
  }
  return { items: items.toSpliced(firstIndex, 2, group), groupId: group.id }
}

/** Replaces a group with its members, which keep its on or off state. */
export function splitGroup(items: SortableEntry[], id: string) {
  return items.flatMap((entry) =>
    entry.id === id && entry.members
      ? entry.members.map((m) => ({ ...m, enabled: entry.enabled }))
      : [entry]
  )
}

export function setEnabled(
  items: SortableEntry[],
  id: string,
  enabled: boolean
) {
  return updateEntry(items, id, (entry) => ({ ...entry, enabled }))
}

export function rename(items: SortableEntry[], id: string, name: string) {
  return updateEntry(items, id, (entry) => ({ ...entry, name }))
}

/** Why a group cannot take a name, or undefined when it can. */
export function nameError(items: SortableEntry[], id: string, name: string) {
  if (!name) return "Enter a name"
  const taken = items.some((entry) =>
    [entry, ...(entry.members ?? [])].some(
      (i) => i.id !== id && i.name.toLowerCase() === name.toLowerCase()
    )
  )
  return taken ? "Already used" : undefined
}
