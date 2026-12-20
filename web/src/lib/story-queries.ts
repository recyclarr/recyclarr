// Helpers that play functions of several pages use to find what a story shows

import { expect, waitFor, within } from "storybook/test"

/** The part of a play function's context that these helpers use. */
export type PlayContext = { canvasElement: HTMLElement }

/** Queries over the whole document: panels, dialogs, and pop-ups render outside the story root. */
export function body(canvasElement: HTMLElement) {
  return within(canvasElement.ownerDocument.body)
}

/** Waits until `element` is visible: panels, dialogs, and pop-ups fade in. */
export async function shown(element: Promise<HTMLElement>) {
  const found = await element
  await waitFor(() => expect(found).toBeVisible())
  return found
}
