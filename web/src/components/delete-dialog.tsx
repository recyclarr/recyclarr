import { useState } from "react"
import { LoaderCircle } from "lucide-react"

import { errorMessage } from "@/lib/instance-display"

import { MessageAlert } from "./message-alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog"
import { Button } from "./ui/button"

/**
 * Asks the user to confirm deleting an item, such as an instance or a quality profile (UX rules,
 * Destructive actions). `result` says what deleting it does. The dialog stays open while the
 * delete runs and when it fails, so the failure shows beside the action that caused it.
 */
export function DeleteDialog(props: {
  name: string
  result: string
  open: boolean
  onOpenChange: (open: boolean) => void
  remove: () => Promise<unknown>
  onDeleted: () => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string>()

  function changeOpen(open: boolean) {
    if (deleting) return
    if (!open) setError(undefined)
    props.onOpenChange(open)
  }

  async function confirm() {
    setDeleting(true)
    setError(undefined)
    try {
      await props.remove()
      props.onDeleted()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AlertDialog open={props.open} onOpenChange={changeOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {props.name}?</AlertDialogTitle>
          <AlertDialogDescription>{props.result}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <MessageAlert
            title={`${props.name}: delete failed`}
            messages={[error]}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={deleting} onClick={confirm}>
            {deleting && <LoaderCircle className="animate-spin" />}
            {deleting ? "Deleting" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
