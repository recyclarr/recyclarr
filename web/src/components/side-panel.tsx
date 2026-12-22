import { useRef, type ReactNode } from "react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "./ui/sheet"

/**
 * The side panel that a page opens for one item or one long list (UX rules, Dialogs and side
 * panels). The title and `footer` stay in place while the body between them scrolls, and closing
 * returns the focus to the control that opened it. The page keeps the changes: a panel's Done
 * hands them over, and the page's own Save stores them. `description` appears only when it adds
 * what the title does not say.
 */
export function SidePanel(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  footer?: ReactNode
  children: ReactNode
}) {
  const opener = useRef<Element>(null)
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement
        }}
        onCloseAutoFocus={(event) => {
          // Radix returns the focus only to a trigger inside the sheet, and pages open it by state
          if (!(opener.current instanceof HTMLElement)) return
          event.preventDefault()
          opener.current.focus()
        }}
        // Radix links the panel to its description; without one, it must be told there is none
        {...(!props.description && { "aria-describedby": undefined })}
      >
        {/* Right padding keeps a wrapping title clear of the close button */}
        <SheetHeader className="pr-12">
          <SheetTitle>{props.title}</SheetTitle>
          {props.description && (
            <SheetDescription>{props.description}</SheetDescription>
          )}
        </SheetHeader>
        {/* Focusable so keyboard users can scroll a body without controls */}
        <div
          role="region"
          aria-label={props.title}
          tabIndex={0}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {props.children}
        </div>
        {props.footer && (
          <SheetFooter className="border-t">{props.footer}</SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
