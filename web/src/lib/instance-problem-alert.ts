import type { ComponentProps } from "react"

import type {
  InstanceResponse,
  ProblemResponse,
} from "@/api/generated/recyclarr"
import type { AlertLine, MessageAlert } from "@/components/message-alert"

import { problemEffect } from "./instance-display"

/** A problem as an alert line, keyed by position since two can share the same text. */
export function problemLine(
  problem: ProblemResponse,
  index: number
): AlertLine {
  return {
    id: `problem-${index}`,
    message: problem.detail,
    docs: problem.links,
  }
}

/**
 * Why the server does not use the instance's latest settings, and what syncs do meanwhile. No
 * alert shows for an instance without a problem. `messages` replaces the instance's own errors on
 * a page that shows some of them elsewhere, such as under a field.
 */
export function instanceProblemAlert(
  instance: InstanceResponse,
  messages: (string | AlertLine)[] = instance.errors.map(problemLine)
): ComponentProps<typeof MessageAlert> {
  const effect = problemEffect(instance)
  return { title: effect ?? "", messages: effect ? messages : [] }
}
