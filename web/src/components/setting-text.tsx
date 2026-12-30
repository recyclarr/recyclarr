/**
 * One setting as plain text, for a page the user cannot edit: its label, then its value on the
 * right. Settings of one section line up in one column.
 */
export function SettingText(props: { label: string; value: string }) {
  return (
    <div className="flex max-w-md justify-between gap-4 text-sm">
      <span className="text-muted-foreground">{props.label}</span>
      <span className="text-right wrap-anywhere whitespace-pre-line">
        {props.value}
      </span>
    </div>
  )
}
