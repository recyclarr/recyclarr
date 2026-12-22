import { useState } from "react"

/**
 * Which item a page's side panel shows. The target stays after closing, so the panel keeps its
 * content while it slides out. Give the panel `key`, which changes with each opening, so an edit
 * the user canceled never comes back.
 */
export function usePanel<T>() {
  const [panel, setPanel] = useState<{
    target?: T
    open: boolean
    key: number
  }>({ open: false, key: 0 })

  const close = () => setPanel((p) => ({ ...p, open: false }))
  return {
    ...panel,
    show: (target: T) =>
      setPanel((p) => ({ target, open: true, key: p.key + 1 })),
    close,
    onOpenChange: (open: boolean) => {
      if (!open) close()
    },
  }
}
