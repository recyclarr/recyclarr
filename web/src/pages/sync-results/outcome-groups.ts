import type { OutcomeResponse } from "@/api/generated/recyclarr"

/** Where a group of outcomes happened: the instance and its service ("Radarr"). */
export type OutcomePlace = { instance: string; service: string }

/** One column a code adds to its list, read from the outcome's `data`. */
type DataColumn = {
  heading: (place: OutcomePlace) => string
  value: (data: unknown) => string | number | undefined
  numeric?: boolean
}

/**
 * How the page words many outcomes of one code as one line: the line itself, the title of the
 * panel that lists them, and the columns the code's data adds to the name and trash ID every
 * outcome has.
 */
type OutcomeGroup = {
  summary: (count: number, place: OutcomePlace) => string
  title: string
  columns: DataColumn[]
}

const hasServiceId = (data: unknown): data is { serviceId: number } =>
  typeof data === "object" &&
  data !== null &&
  "serviceId" in data &&
  typeof data.serviceId === "number"

const SERVICE_ID: DataColumn = {
  heading: (place) => `${place.service} ID`,
  value: (data) => (hasServiceId(data) ? data.serviceId : undefined),
  numeric: true,
}

/**
 * The codes the page groups, by code. A code without an entry, including any code the server
 * adds later, shows each outcome on its own line.
 */
const OUTCOME_GROUPS: Partial<Record<string, OutcomeGroup>> = {
  customFormatAdopted: {
    summary: (n, place) =>
      `Recyclarr now manages ${n} custom formats that already existed in ${place.service}.`,
    title: "Custom formats Recyclarr now manages",
    columns: [SERVICE_ID],
  },
  qualityProfileAdopted: {
    summary: (n, place) =>
      `Recyclarr now manages ${n} quality profiles that already existed in ${place.service}.`,
    title: "Quality profiles Recyclarr now manages",
    columns: [SERVICE_ID],
  },
}

/** A code that appears this many times or more groups; a lone outcome keeps its own line. */
const GROUP_AT = 2

/** The rows of a grouped outcome's list, under `columns`. */
export type OutcomeList = {
  title: string
  /** Shown under the title, so the panel says which instance it lists. */
  description: string
  columns: { heading: string; numeric?: boolean; hideOnPhone?: boolean }[]
  rows: { key: string; cells: (string | number)[] }[]
}

/** Many outcomes of one code, worded as one line with a list of them all. */
export type OutcomeGroupView = {
  severity: OutcomeResponse["severity"]
  summary: string
  list: OutcomeList
}

type GroupedOutcome = { outcome: OutcomeResponse } | OutcomeGroupView

/**
 * Splits `outcomes` into lone outcomes and groups: every code with an entry and at least
 * `GROUP_AT` outcomes becomes one group, placed where its first outcome was.
 */
export function groupOutcomes(
  outcomes: OutcomeResponse[],
  place: OutcomePlace
): GroupedOutcome[] {
  const done = new Set<string>()
  return outcomes.flatMap((o): GroupedOutcome[] => {
    const group = OUTCOME_GROUPS[o.code]
    const members = outcomes.filter((m) => m.code === o.code)
    if (!group || members.length < GROUP_AT) return [{ outcome: o }]
    if (done.has(o.code)) return []
    done.add(o.code)
    return [
      {
        severity: o.severity,
        summary: group.summary(members.length, place),
        list: outcomeList(group, members, place),
      },
    ]
  })
}

function outcomeList(
  group: OutcomeGroup,
  members: OutcomeResponse[],
  place: OutcomePlace
): OutcomeList {
  const name = (o: OutcomeResponse) =>
    o.subject?.name ?? o.subject?.trashId ?? ""
  return {
    title: group.title,
    description: place.instance,
    columns: [
      { heading: "Name" },
      { heading: "Trash ID", hideOnPhone: true },
      ...group.columns.map((c) => ({
        heading: c.heading(place),
        numeric: c.numeric,
      })),
    ],
    rows: members
      .toSorted((a, b) => name(a).localeCompare(name(b)))
      .map((o, i) => ({
        key: `${o.subject?.trashId ?? name(o)}-${i}`,
        cells: [
          name(o),
          o.subject?.trashId ?? "",
          ...group.columns.map((c) => c.value(o.data) ?? ""),
        ],
      })),
  }
}
