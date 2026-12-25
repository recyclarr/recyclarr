/** `text` as a regular expression that matches it literally. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Text of a search result, with what the search matched highlighted, so the user sees why the result
 * is there. Without a `term`, it is plain text.
 */
export function SearchMatch(props: { text: string; term?: string }) {
  const term = props.term?.trim()
  if (!term) return props.text
  // Splitting on a group keeps the matches, at the odd places
  const parts = props.text.split(new RegExp(`(${literal(term)})`, "gi"))
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-xs bg-primary/20 text-foreground">
        {part}
      </mark>
    ) : (
      part
    )
  )
}
