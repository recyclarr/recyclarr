import { useState } from "react"
import { LoaderCircle } from "lucide-react"

import { MessageAlert } from "@/components/message-alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"

import { errorMessage } from "@/lib/instance-display"

/**
 * Asks the user to confirm deleting an instance. The dialog stays open while the delete runs and
 * when it fails, so the failure shows beside the action that caused it.
 */
export function DeleteInstanceDialog(props: {
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
  remove: (name: string) => Promise<unknown>
  onDeleted: (name: string) => void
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
      await props.remove(props.name)
      props.onDeleted(props.name)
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
          <AlertDialogDescription>
            This removes it from your config.
          </AlertDialogDescription>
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
