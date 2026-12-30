import { useState } from "react"
import { toast } from "sonner"

import { DeleteDialog } from "./delete-dialog"
import { Button } from "./ui/button"

/**
 * Deletes the item of the page it is on, from the page's header (UX rules, Destructive actions). It
 * asks first, with a `DeleteDialog` that `kind`, `name`, and `result` describe, and says when the
 * item is gone. `onDeleted` then leaves the page, whose item no longer exists.
 */
export function DeleteButton(props: {
  kind: string
  name: string
  result: string
  remove: () => Promise<unknown>
  onDeleted: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="destructive-outline" onClick={() => setOpen(true)}>
        Delete
      </Button>
      <DeleteDialog
        {...props}
        open={open}
        onOpenChange={setOpen}
        onDeleted={() => {
          setOpen(false)
          toast.success(`${props.name}: deleted from Recyclarr`)
          props.onDeleted()
        }}
      />
    </>
  )
}
