// Helpers that play functions of several pages use to find what a story shows

import { expect, screen, userEvent, waitFor, within } from "storybook/test"

/** The part of a play function's context that these helpers use. */
export type PlayContext = { canvasElement: HTMLElement }

/** Queries over the whole document: panels, dialogs, and pop-ups render outside the story root. */
export function body(canvasElement: HTMLElement) {
  return within(canvasElement.ownerDocument.body)
}

/** The page header, which holds the title and the line of facts under it. */
export function pageHeader(context: PlayContext) {
  const title = within(context.canvasElement).getByRole("heading", {
    level: 1,
  })
  const element = title.closest("header")
  if (!element) throw new Error("No page header")
  return element
}

/**
 * Waits until `element` is visible: panels, dialogs, and pop-ups fade in. Under the full test run's
 * load the fade can take over a second, so the wait allows longer than the default.
 */
export async function shown(element: Promise<HTMLElement>) {
  const found = await element
  await waitFor(() => expect(found).toBeVisible(), { timeout: 5000 })
  return found
}

/** Replaces a field's text in one step, so a visible story does not type it out. */
export async function fill(field: HTMLElement, text: string) {
  await userEvent.clear(field)
  await userEvent.paste(text)
}

/**
 * Parameters of a story that ends with a `Select` open. Radix hides the page behind it from screen
 * readers and keeps the focus in the options, which axe cannot see: it reports the hidden page's
 * controls as reachable.
 */
export const SELECT_OPEN = {
  a11y: { config: { rules: [{ id: "aria-hidden-focus", enabled: false }] } },
}

/** Picks an item of the `ListDetail` named `label`: in its list, or in its dropdown when narrow. */
export async function pickInSplit(label: string, name: RegExp) {
  const picker = await waitFor(
    () =>
      screen.queryByRole("navigation", { name: label }) ??
      screen.getByRole("combobox", { name: label })
  )
  if (picker.role !== "combobox") {
    await userEvent.click(within(picker).getByRole("button", { name }))
    return
  }
  await userEvent.click(picker)
  await userEvent.click(await screen.findByRole("option", { name }))
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
}
