import type { RouterHistory } from "@tanstack/react-router"

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The address of the page Back leads to from this entry; see `withOrigins`. */
    origin?: string
  }
}

/** The path of an app-internal address, without its query or hash. */
export const pathOf = (href: string) =>
  new URL(href, "http://origin.invalid").pathname

/**
 * The app's history with each entry's origin: the address of the page the user left to reach it,
 * which is the page browser Back leads to. Pages and links never set it.
 *
 * - A new entry for another path records the current entry's address as its origin.
 * - A new entry for the same path (only the query or hash changes) records none, so a page never
 *   leads back to itself. A new entry for the current address replaces the current one instead.
 * - A replaced entry keeps the origin of the entry it replaces, because replacing an entry leaves
 *   the entries before it alone. Redirects replace their entry, so they never become an origin.
 *   A form that leads elsewhere after saving must replace its entry for the same reason.
 *
 * The browser keeps each entry's state across a refresh, and so the origin. An address opened in a
 * new tab or from a shared link has none.
 */
export function withOrigins(history: RouterHistory): RouterHistory {
  const replace: RouterHistory["replace"] = (path, state, navigateOpts) => {
    const { origin } = history.location.state
    history.replace(path, { ...state, origin }, navigateOpts)
  }
  const push: RouterHistory["push"] = (path, state, navigateOpts) => {
    const current = history.location
    // The router pushes a link to the current address when the entry has an origin, because the
    // origin makes the states differ; browsers replace on a same-address link, and so does this
    if (path === current.href) return replace(path, state, navigateOpts)
    const origin = pathOf(path) === current.pathname ? undefined : current.href
    history.push(path, { ...state, origin }, navigateOpts)
  }
  // Inherits from the history instead of copying it, so its `location` getter stays live
  return Object.create(history, {
    push: { value: push },
    replace: { value: replace },
  }) as RouterHistory
}
