import { expect, userEvent, within } from "storybook/test"

import { ADOPTED_RESULTS } from "@/lib/sample-syncs"

import preview from "../../../.storybook/preview"
import { ProblemBoxes } from "./problem-boxes"
import { instanceView, resourceTypeView } from "./story-fixtures"

const adoptedFormats = instanceView("radarr", ADOPTED_RESULTS).resourceTypes[0]

const meta = preview.meta({
  component: ProblemBoxes,
  parameters: {
    // The list opens in a panel fixed to the window
    docs: { story: { inline: false, height: "720px" } },
  },
  render: (args) => (
    <div className="flex flex-col gap-4">
      <ProblemBoxes {...args} />
    </div>
  ),
  args: {
    problems: resourceTypeView("radarr-4k", "qualityProfiles").problems,
    level: 3,
  },
})

/** An error, a warning, and a note, each in a box of its severity. */
export const Default = meta.story()

/**
 * 65 notes of one code read as one line with a Show list button; the box still counts all 65, as
 * every other level does.
 */
export const Grouped = meta.story({
  args: { problems: adoptedFormats?.problems ?? [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "65 notes" })
    ).toBeVisible()
    await expect(
      canvas.getByText(
        "Recyclarr now manages 65 custom formats that already existed in Radarr."
      )
    ).toBeVisible()
  },
})

/** Show list opens a side panel that lists every grouped note by name. */
export const ListOpen = meta.story({
  args: { problems: adoptedFormats?.problems ?? [] },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show list" }))
    const panel = within(canvasElement.ownerDocument.body).getByRole("dialog", {
      name: "Custom formats Recyclarr now manages",
    })
    const rows = within(panel).getAllByRole("row")
    await expect(rows).toHaveLength(66)
    await expect(
      within(rows[1] as HTMLElement).getAllByRole("cell")[0]
    ).toHaveTextContent("4OD")
  },
})
