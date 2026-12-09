import { useState } from "react"
import { expect, userEvent, within } from "storybook/test"

import { cn } from "cn"

import { TooltipProvider } from "@/components/ui/tooltip"

import preview from "../../../.storybook/preview"
import { ColumnHeadings, ResourceTypeRow, ROWS } from "./resource-type-row"
import { resourceTypeView } from "./story-fixtures"
import type { ResourceTypeView } from "./sync-results-model"

/** The row under its column headings, opening and closing on its own. */
function Row(props: {
  resourceType: ResourceTypeView
  preview: boolean
  defaultOpen: boolean
}) {
  const [open, setOpen] = useState(props.defaultOpen)
  return (
    <div className={cn(ROWS, "flex flex-col")}>
      <ColumnHeadings />
      <ul>
        <ResourceTypeRow
          resourceType={props.resourceType}
          preview={props.preview}
          open={open}
          onOpenChange={setOpen}
        />
      </ul>
    </div>
  )
}

const meta = preview.meta({
  component: ResourceTypeRow,
  render: (args) => (
    <Row
      resourceType={args.resourceType}
      preview={args.preview}
      defaultOpen={args.open}
    />
  ),
  args: {
    resourceType: resourceTypeView("radarr-4k", "customFormats"),
    preview: false,
    open: false,
    onOpenChange: () => undefined,
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
})

/** Closed: counts of warnings, notes, and changed items; hovering a count names it. */
export const Default = meta.story()

/**
 * Opened: problems in boxes by severity, then changed items by action, then a count of the items
 * that already matched.
 */
export const Open = meta.story({
  args: {
    resourceType: resourceTypeView("radarr-4k", "qualityProfiles"),
    open: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^\d+ unchanged$/)).toBeVisible()
    await expect(canvas.queryByText(/already matched/)).toBeNull()
  },
})

/** A preview: changes read as what the sync would do. */
export const Preview = meta.story({ args: { preview: true, open: true } })

/** Nothing to list, so the row does not open. */
export const NoChanges = meta.story({
  args: { resourceType: resourceTypeView("radarr-kids", "customFormats") },
})

/**
 * Did not run because a resource type it depends on did not sync: its badge says Skipped, and a
 * note it opens to names the one that failed.
 */
export const Skipped = meta.story({
  args: { resourceType: resourceTypeView("sonarr-anime", "qualityProfiles") },
  play: async ({ canvas }) => {
    const row = canvas.getByRole("button", { name: /^Quality Profiles/ })
    await expect(row).toHaveTextContent("Skipped")
    await expect(within(row).getByLabelText("1 note")).toBeVisible()
    await userEvent.click(row)
    await expect(
      await canvas.findByText("Skipped because Custom Formats did not sync.")
    ).toBeVisible()
  },
})
