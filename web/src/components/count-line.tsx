import { STATUS_TONES, type StatusTone } from "./status-badge"

/** One count in words, such as "2 warnings"; `tone` colors it like its status. */
export type Count = { text: string; tone?: StatusTone }

/**
 * Counts in words joined by middle dots, such as "1 error · 6 created" (UX rules, Lists). A
 * problem count takes its status color; other counts stay gray. A dot stays at the end of a line
 * when the counts wrap. Renders nothing without counts.
 */
export function CountLine(props: { counts: Count[] }) {
  const last = props.counts.length - 1
  if (last < 0) return null
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
      {props.counts.map((count, i) => (
        <span key={i} className="flex items-center gap-2">
          <span className={count.tone && STATUS_TONES[count.tone].text}>
            {count.text}
          </span>
          {i < last && <span aria-hidden>·</span>}
        </span>
      ))}
    </span>
  )
}
