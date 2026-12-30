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

const BUSY = { Delete: "Deleting", Remove: "Removing" }

/**
 * Asks the user to confirm deleting an item (UX rules, Destructive actions). `kind` says what the
 * item is, such as "instance", since its name alone may not. The title says that it goes from
 * Recyclarr, since Sonarr or Radarr may have an item of the same name. `result` finishes the
 * sentence that starts with the name and says what stays there: "will be deleted from Recyclarr. It
 * stays in Radarr." The dialog stays open while the delete runs and when it fails, so the failure
 * shows beside the action that caused it. With `action` "Remove", the item only leaves the place
 * that shows it, such as a group in a profile.
 */
export function DeleteDialog(props: {
  kind: string
  name: string
  action?: "Delete" | "Remove"
  result: string
  open: boolean
  onOpenChange: (open: boolean) => void
  remove: () => Promise<unknown>
  onDeleted: () => void
}) {
  const { action = "Delete" } = props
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
          <AlertDialogTitle>
            {action} {props.kind}
            {action === "Delete" && " from Recyclarr"}?
          </AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            &quot;{props.name}&quot; {props.result}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <MessageAlert
            title={`${props.name}: ${action.toLowerCase()} failed`}
            messages={[error]}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={deleting} onClick={confirm}>
            {deleting && <LoaderCircle className="animate-spin" />}
            {deleting ? BUSY[action] : `${action} ${props.kind}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
