import { STATUS_TONES } from "./status-badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/**
 * Marks a row that hides a setting with an error, such as a closed side panel or a part of a
 * profile, so the user can follow the mark to the message beside the setting. Renders nothing
 * without errors.
 */
export function ErrorMark(props: { count: number }) {
  if (props.count === 0) return null
  const { icon: Icon, text } = STATUS_TONES.bad
  const label = props.count === 1 ? "1 error" : `${props.count} errors`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" aria-label={label} className={`flex shrink-0 ${text}`}>
          <Icon aria-hidden className="size-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
