import { SkipBadge } from "./skip-badge"

/**
 * One setting as plain text, for a page the user cannot edit: its label, then its value on the
 * right. Settings of one section line up in one column. `skipReason` marks a value that syncs
 * skip, as a `SkipBadge` takes it.
 */
export function SettingText(props: {
  label: string
  value: string
  skipReason?: string
}) {
  return (
    <div className="flex max-w-md justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{props.label}</span>
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
        <span className="text-right wrap-anywhere whitespace-pre-line">
          {props.value}
        </span>
        <SkipBadge reason={props.skipReason} />
      </div>
    </div>
  )
}
