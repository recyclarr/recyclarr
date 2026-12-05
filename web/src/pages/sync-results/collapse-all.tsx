import { useState } from "react"
import { ChevronsDownUp } from "lucide-react"

import { Button } from "@/components/ui/button"

/**
 * Which sections of the page are open, by key. The page owns it, so a Collapse all button can
 * close every level below it.
 */
export type Openness = {
  isOpen: (key: string) => boolean
  setOpen: (keys: string[], open: boolean) => void
}

/** Open sections, starting with `initial`. */
export function useOpenness(initial: () => string[]): Openness {
  const [open, setOpenKeys] = useState<ReadonlySet<string>>(
    () => new Set(initial())
  )
  return {
    isOpen: (key) => open.has(key),
    setOpen: (keys, value) =>
      setOpenKeys((current) => {
        const next = new Set(current)
        for (const key of keys) {
          if (value) next.add(key)
          else next.delete(key)
        }
        return next
      }),
  }
}

/**
 * Closes every section in `keys`, which covers its level and every level below. There is no
 * Expand all: users open what they want to read. Disabled while none of them is open. `size` is
 * `sm` above the page's cards and `xs` inside a card. `label` names what it closes for screen
 * readers, such as "radarr-4k resource types".
 */
export function CollapseAll(props: {
  keys: string[]
  openness: Openness
  size: "sm" | "xs"
  label: string
}) {
  const anyOpen = props.keys.some(props.openness.isOpen)
  return (
    <Button
      variant="ghost"
      size={props.size}
      disabled={!anyOpen}
      aria-label={`Collapse all ${props.label}`}
      onClick={() => props.openness.setOpen(props.keys, false)}
    >
      <ChevronsDownUp /> Collapse all
    </Button>
  )
}
