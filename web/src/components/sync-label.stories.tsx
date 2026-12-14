import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { SyncLabel } from "./sync-label"
import { Button } from "./ui/button"

const meta = preview.meta({
  component: SyncLabel,
  args: { idle: "Sync all", syncing: false },
  render: (args) => (
    <Button disabled={args.syncing}>
      <SyncLabel {...args} />
    </Button>
  ),
})

/** Ready to start a sync. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Sync all" })).toBeEnabled()
  },
})

/** A sync the button covers waits or runs. */
export const Syncing = meta.story({
  args: { syncing: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Syncing" })).toBeDisabled()
  },
})
