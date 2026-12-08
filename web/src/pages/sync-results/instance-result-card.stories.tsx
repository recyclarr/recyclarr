import { expect, within } from "storybook/test"

import { TooltipProvider } from "@/components/ui/tooltip"
import { withStoryRouter } from "@/lib/story-router"

import preview from "../../../.storybook/preview"
import { useOpenness } from "./collapse-all"
import {
  errorRowKeys,
  InstanceResultCard,
  instanceKey,
} from "./instance-result-card"
import {
  BLOCKED_INSTANCE,
  finishedJob,
  INTERRUPTED_JOB,
  INTERRUPTED_RESULTS,
  instanceView,
  NOTHING_CHANGED_RESULTS,
  PARTIAL_RESULTS,
  RUNNING_JOB,
} from "./story-fixtures"
import { runningView, type InstanceResultView } from "./sync-results-model"

/** The card as the page shows it: open, with its error rows open. */
function OpenCard(props: { instance: InstanceResultView; preview: boolean }) {
  const openness = useOpenness(() => [
    instanceKey(props.instance),
    ...errorRowKeys(props.instance),
  ])
  return <InstanceResultCard {...props} openness={openness} />
}

const meta = preview.meta({
  component: InstanceResultCard,
  render: (args) => (
    <OpenCard instance={args.instance} preview={args.preview} />
  ),
  args: {
    instance: instanceView("radarr-4k"),
    preview: false,
    // OpenCard supplies the real one
    openness: { isOpen: () => false, setOpen: () => undefined },
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
    withStoryRouter,
  ],
})

/**
 * An instance that partly synced: its row with errors starts open. "Go to instance" opens the
 * instance's panel on the Instances page.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Go to instance" })
    ).toHaveAttribute("href", "/instances?instance=radarr-4k")
  },
})

/** A resource type skipped because another failed names the one that failed. */
export const SkippedByFailure = meta.story({
  args: { instance: instanceView("sonarr-anime") },
  play: async ({ canvas }) => {
    const row = canvas.getByText("Quality Profiles").closest("li")
    await expect(row).toHaveTextContent("Skipped")
    await expect(row).toHaveTextContent("Custom Formats did not sync")
  },
})

/** Sonarr or Radarr could not be reached, so no resource type ran. */
export const Unreachable = meta.story({
  args: { instance: instanceView("radarr-old") },
})

/**
 * Settings problems found before anything ran stopped every resource type; the bar counts them.
 */
export const ConfigurationBlocked = meta.story({
  args: {
    instance: instanceView(
      "sonarr-4k",
      { ...PARTIAL_RESULTS, instances: [BLOCKED_INSTANCE] },
      finishedJob({ ...PARTIAL_RESULTS, instances: [BLOCKED_INSTANCE] })
    ),
  },
  play: async ({ canvas }) => {
    const bar = within(canvas.getByRole("heading", { level: 2 }))
    await expect(bar.getByLabelText("1 error")).toBeVisible()
    await expect(bar.getByLabelText("1 warning")).toBeVisible()
    await expect(canvas.getByText("1 error")).toBeVisible()
    await expect(canvas.getByText("1 warning")).toBeVisible()
    await expect(canvas.queryByText("Resource type")).toBeNull()
  },
})

/**
 * A narrow card whose rows changed nothing: no row can open, so no Collapse all, and the rows
 * start right below the line that separates them from the heading.
 */
export const NarrowNothingChanged = meta.story({
  args: {
    instance: instanceView("radarr-kids", NOTHING_CHANGED_RESULTS),
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: /^Collapse all/ })
    ).toBeNull()
    const list = canvas.getByText("Custom Formats").closest("ul")
    const rows = list?.parentElement
    await expect(list).not.toBeNull()
    // The rows' 12px top padding and the separator line, and no empty strip above them
    const gap =
      (list?.getBoundingClientRect().top ?? 0) -
      (rows?.getBoundingClientRect().top ?? 0)
    await expect(gap).toBeLessThanOrEqual(16)
  },
})

/** The sync stopped while it synced this instance. */
export const Interrupted = meta.story({
  args: {
    instance: instanceView("radarr-4k", INTERRUPTED_RESULTS, INTERRUPTED_JOB),
  },
})

/** While the sync runs, a card is a plain bar with the instance's progress and no counts. */
export const Syncing = meta.story({
  args: {
    instance: runningView(RUNNING_JOB).instances[0],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Syncing")).toBeVisible()
    await expect(canvas.queryByLabelText(/warning|note|error/)).toBeNull()
  },
})
