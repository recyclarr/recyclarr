import { expect, userEvent } from "storybook/test"

import { body, shown } from "@/lib/story-queries"

import preview from "../../.storybook/preview"
import { OutcomeIcon } from "./outcome-icon"
import { SyncResultBadge } from "./sync-result-badge"
import { TooltipProvider } from "./ui/tooltip"

const meta = preview.meta({
  component: OutcomeIcon,
  // Shown after a status badge, where pages place it
  render: (args) => (
    <TooltipProvider>
      <span className="flex items-center gap-2">
        <SyncResultBadge kind="succeeded" />
        <OutcomeIcon {...args} />
      </span>
    </TooltipProvider>
  ),
})

/** Warnings and notes: the warning icon, with both counts on hover. */
export const WarningsAndNotes = meta.story({
  args: { outcomes: { error: 0, warning: 2, info: 1 } },
  play: async ({ canvas, canvasElement }) => {
    const icon = canvas.getByRole("img", { name: "2 warnings, 1 note" })
    await userEvent.hover(icon)
    await expect(
      await shown(body(canvasElement).findByRole("tooltip"))
    ).toHaveTextContent("2 warnings, 1 note")
  },
})

/** Warnings alone. */
export const WarningsOnly = meta.story({
  args: { outcomes: { error: 0, warning: 1, info: 0 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "1 warning" })).toBeVisible()
  },
})

/** Notes alone: the gray info icon. */
export const NotesOnly = meta.story({
  args: { outcomes: { error: 0, warning: 0, info: 3 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "3 notes" })).toBeVisible()
  },
})

/** No warnings or notes, or errors only: nothing shows, the badge says enough. */
export const None = meta.story({
  tags: ["behavior"],
  args: { outcomes: { error: 1, warning: 0, info: 0 } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("img")).toBeNull()
  },
})
