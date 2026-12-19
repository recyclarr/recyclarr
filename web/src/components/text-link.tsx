import type { ComponentProps } from "react"
import { createLink } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"

import { cn } from "cn"

/**
 * A link outside a sentence, such as "Manage instances": sea green text that shows an underline
 * on hover, ending in a chevron (UX rules, Links and buttons). Padding grows its tap area to 28
 * pixels, and 44 on touch screens, while equal negative margins keep the text where it would be
 * without it. Use a `Button` for actions on the current page, and a default `Button` around a
 * `Link` only for an area's main next step.
 */
export function TextAnchor({
  className,
  children,
  ...anchor
}: ComponentProps<"a">) {
  return (
    <a
      {...anchor}
      className={cn(
        "-my-1 inline-flex shrink-0 items-center gap-1 rounded-sm py-1 text-sm font-medium",
        "text-primary underline-offset-4 outline-none hover:underline",
        "focus-visible:ring-2 focus-visible:ring-ring/50",
        "any-pointer-coarse:-my-3 any-pointer-coarse:py-3",
        className
      )}
    >
      {children}
      <ChevronRight aria-hidden className="size-4" />
    </a>
  )
}

/** `TextAnchor` that goes to a page of the app, with the router's `to`, `params`, and `search`. */
export const TextLink = createLink(TextAnchor)
