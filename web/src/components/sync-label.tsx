import { LoaderCircle, RefreshCw } from "lucide-react"

/**
 * The icon and words inside a button that starts a sync, such as Sync all or Sync now: a spinner
 * and "Syncing" while a sync it covers waits or runs. The button itself stays disabled meanwhile.
 */
export function SyncLabel(props: { syncing: boolean; idle: string }) {
  return props.syncing ? (
    <>
      <LoaderCircle className="animate-spin" /> Syncing
    </>
  ) : (
    <>
      <RefreshCw /> {props.idle}
    </>
  )
}
