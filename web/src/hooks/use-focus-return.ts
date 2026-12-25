import { useRef } from "react"

/**
 * Returns the focus to the control that opened a panel or dialog, once it closes. Radix does so
 * only for a trigger inside its own root, and pages open most panels by state. When the control is
 * gone, such as the button of a deleted item, Radix's own handling applies.
 */
export function useFocusReturn() {
  const opener = useRef<Element>(null)
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement
    },
    onCloseAutoFocus: (event: Event) => {
      const control = opener.current
      if (!(control instanceof HTMLElement) || !control.isConnected) return
      if (control === document.body) return
      event.preventDefault()
      control.focus()
    },
  }
}
