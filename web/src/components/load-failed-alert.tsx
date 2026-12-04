import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/**
 * Shown in place of a page's content when the page cannot load its main data: what could not
 * load, the reason, and Try again. While the retry runs, the button is disabled and spins.
 */
export function LoadFailedAlert(props: {
  title: string
  reason: string
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{props.title}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        {props.reason}
        <Button
          variant="outline"
          size="sm"
          disabled={props.retrying}
          onClick={props.onRetry}
        >
          {props.retrying ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <RefreshCw />
          )}
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  )
}
