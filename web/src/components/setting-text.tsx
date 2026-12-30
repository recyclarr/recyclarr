import { SkipBadge } from "./skip-badge"

/**
 * One setting as plain text, for a page the user cannot edit: its label, then its value on the
 * right. Settings of one section line up in one column. `skipReason` marks a value that syncs
 * skip, as a `SkipBadge` takes it. `detail` is the longer text that the value names, such as the
 * pattern of a naming format.
 */
export function SettingText(props: {
  label: string
  value: string
  skipReason?: string
  detail?: string
}) {
  return (
    <div className="flex max-w-md flex-col gap-1 text-sm">
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">{props.label}</span>
        <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
          <span className="text-right wrap-anywhere whitespace-pre-line">
            {props.value}
          </span>
          <SkipBadge reason={props.skipReason} />
        </div>
      </div>
      {props.detail && (
        <p className="text-xs wrap-anywhere text-muted-foreground">
          {props.detail}
        </p>
      )}
    </div>
  )
}
