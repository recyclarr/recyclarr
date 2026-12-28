import type { ComponentProps } from "react"

import type { MessageAlert } from "@/components/message-alert"

import { errorMessage } from "./instance-display"

/**
 * What a page says when the server could not download the provider data that its query needs. The
 * query asks again on its own, so the alert has no Try again: repeating the request would not
 * restart the server's download. `subject` names what the page cannot load, such as "instances".
 */
export function providerDataAlert(
  error: unknown,
  subject: string
): ComponentProps<typeof MessageAlert> {
  return {
    title: `Cannot load ${subject}`,
    messages: [errorMessage(error), "Recyclarr tries again every 5 minutes."],
  }
}
