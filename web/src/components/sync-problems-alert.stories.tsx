import { expect, fn } from "storybook/test"

import { ALL_INSTANCES } from "@/lib/sync-outcome"
import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { SyncProblemsAlert } from "./sync-problems-alert"

const JOB_ID = "0b6f3c1e-2a4d-4e8b-9c7f-5d1a2b3c4d5e"

const meta = preview.meta({
  component: SyncProblemsAlert,
  args: { onDismiss: fn() },
  decorators: [withStoryRouter],
})

/** Instances whose sync did not finish cleanly; a line for a sync that ran links to its results. */
export const Default = meta.story({
  args: {
    problems: new Map([
      [
        "radarr-4k",
        { reason: "The server could not be reached.", jobId: JOB_ID },
      ],
      ["radarr-main", { reason: "Custom Formats failed.", jobId: JOB_ID }],
    ]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("2 instances did not sync")).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Details for radarr-4k" })
    ).toHaveAttribute("href", `/syncs/${JOB_ID}?instance=radarr-4k`)
  },
})

/** The server refused a Sync all: one line for all instances, with no results to link to. */
export const RefusedSyncAll = meta.story({
  args: {
    problems: new Map([
      [ALL_INSTANCES, { reason: "Cannot reach the Recyclarr server." }],
    ]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No instances synced")).toBeVisible()
    await expect(canvas.queryByRole("link")).toBeNull()
  },
})
