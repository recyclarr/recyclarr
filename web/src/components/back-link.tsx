import type { MouseEvent } from "react"
import { ArrowLeft } from "lucide-react"

export type BackLinkProps = {
  /** The title of the page the user came from. */
  title: string
  /** The address of that page, followed only when the link opens in a new tab or window. */
  href: string
  /** Goes back in the browser history; a plain click calls it instead of following `href`. */
  onBack: () => void
}

/**
 * "Back to <page>" above the title of a page that is not in the sidebar, naming the page the user
 * came from. `AppFrame` shows it; pages never render it themselves. A plain click goes back in
 * the browser history, so it does what the browser's Back button does; opening it in a new tab or
 * window opens the page it names.
 */
export function BackLink(props: BackLinkProps) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    const modified =
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    if (modified) return
    event.preventDefault()
    props.onBack()
  }

  return (
    <a
      href={props.href}
      onClick={onClick}
      className="-mx-1 inline-flex items-center gap-1.5 rounded-sm px-1 py-1 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none any-pointer-coarse:-my-2 any-pointer-coarse:py-3"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Back to {props.title}
    </a>
  )
}
