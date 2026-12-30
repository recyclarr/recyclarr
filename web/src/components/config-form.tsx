import { useEffect, useRef, type ReactNode } from "react"
import { useBlocker } from "@tanstack/react-router"
import { LoaderCircle } from "lucide-react"

import type { ConfigFormState } from "@/hooks/use-config-form"

import { MessageAlert } from "./message-alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog"
import { Button } from "./ui/button"
import { ButtonPair } from "./ui/button-pair"

/** Asks before the user leaves the page, or closes the tab, with unsaved changes. */
function LeaveDialog(props: { title: string; dirty: boolean }) {
  const blocker = useBlocker({
    // A change of the address within the page, such as the open part, keeps the changes. `add`
    // makes another page of the same path; see `isSamePage`.
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname ||
      "add" in current.search !== "add" in next.search,
    enableBeforeUnload: props.dirty,
    disabled: !props.dirty,
    withResolver: true,
  })
  return (
    <AlertDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => !open && blocker.reset?.()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard changes?</AlertDialogTitle>
          <AlertDialogDescription>
            Your changes to {props.title} are not saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={blocker.proceed}>
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * The form of a configuration page: the settings, then one Cancel and one Save for all of them at
 * the end, which stay in view while the user scrolls. Both buttons wait for a change. Problems about no single setting show in an alert on
 * top; the page shows the others beside their settings, from the same `form`. Leaving the page
 * with unsaved changes asks first. `title` names what the form edits. Render side panels outside
 * it, so their buttons never submit it.
 */
export function ConfigForm<T>(props: {
  title: string
  form: ConfigFormState<T>
  children: ReactNode
}) {
  const { form } = props
  const { failures } = form
  const element = useRef<HTMLFormElement>(null)

  // Each failed save moves the focus to its first error: the alert, a field, or a marked row. The
  // page may first have to show the part that holds it, so this runs until it finds one.
  const focused = useRef(0)
  useEffect(() => {
    if (focused.current === failures) return
    const error = element.current?.querySelector<HTMLElement>(
      "[data-save-failed], [aria-invalid=true], [data-invalid=true]"
    )
    if (!error) return
    focused.current = failures
    error.focus()
  })

  return (
    <form
      ref={element}
      noValidate
      aria-label={props.title}
      onSubmit={(event) => {
        event.preventDefault()
        void form.save()
      }}
      className="flex flex-col gap-8"
    >
      {form.general.length > 0 && (
        // Takes the focus after a failed save, which scrolls it into view from the Save button
        <div data-save-failed tabIndex={-1} className="outline-none">
          <MessageAlert
            title="Not saved"
            messages={form.general.map(({ message, docs, link }, i) => ({
              id: `problem-${i}`,
              message,
              docs,
              link,
            }))}
          />
        </div>
      )}
      {/* The scroll margin keeps a control that gets the focus clear of the buttons */}
      <div className="flex flex-col gap-8 **:scroll-mb-20">
        {props.children}
      </div>
      {/* Slightly wider than the content, so focus outlines never show beside it */}
      <div className="sticky bottom-0 z-10 -mx-1 bg-background px-1">
        <div className="border-t py-4">
          <ButtonPair>
            <Button
              type="button"
              variant="outline"
              disabled={!form.dirty || form.saving}
              onClick={form.cancel}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!form.dirty || form.saving}>
              {form.saving && <LoaderCircle className="animate-spin" />}
              {form.saving ? "Saving" : "Save"}
            </Button>
          </ButtonPair>
        </div>
      </div>
      <LeaveDialog title={props.title} dirty={form.dirty} />
    </form>
  )
}
