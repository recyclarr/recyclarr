import preview from "../../../.storybook/preview"
import { SyncResultBadge } from "./sync-result-badge"

const meta = preview.meta({
  component: SyncResultBadge,
  argTypes: {
    kind: {
      control: "select",
      options: [
        "succeeded",
        "partial",
        "failed",
        "skipped",
        "waiting",
        "syncing",
      ],
    },
  },
})

/** Every change was applied. */
export const Default = meta.story({ args: { kind: "succeeded" } })

/** Some changes were not applied. */
export const Partial = meta.story({ args: { kind: "partial" } })

/** No changes were applied. */
export const Failed = meta.story({ args: { kind: "failed" } })

/** Did not run: the sync stopped first, or a resource type it depends on did not sync. */
export const Skipped = meta.story({ args: { kind: "skipped" } })

/** The sync runs, and this instance waits its turn. */
export const Waiting = meta.story({ args: { kind: "waiting" } })

/** The sync works on this instance now. */
export const Syncing = meta.story({ args: { kind: "syncing" } })
