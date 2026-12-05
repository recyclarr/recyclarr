import { Collapsible as CollapsiblePrimitive } from "radix-ui"

/**
 * A section that opens and closes in place, such as a list row that shows its details below it.
 * `CollapsibleTrigger` toggles it and reports the state to screen readers; `CollapsibleContent`
 * holds what shows while open. Pass `open` and `onOpenChange` when something outside the section
 * also opens or closes it, such as a Collapse all button. Use `Sheet` instead for content that
 * belongs in its own panel, and `Tabs` to switch between views.
 */
function Collapsible({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

function CollapsibleTrigger({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return (
    <CollapsiblePrimitive.CollapsibleTrigger
      data-slot="collapsible-trigger"
      {...props}
    />
  )
}

function CollapsibleContent({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>) {
  return (
    <CollapsiblePrimitive.CollapsibleContent
      data-slot="collapsible-content"
      {...props}
    />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
