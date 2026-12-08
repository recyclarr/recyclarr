import { Clock, Server } from "lucide-react"
import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { type PageStat, PageStats } from "./page-stats"

const STATS: PageStat[] = [
  { label: "Instances", value: 4, icon: Server },
  { label: "Need attention", value: 2, tone: "bad" },
  {
    label: "Next sync",
    value: "6:00 PM",
    note: "last 3 hours ago",
    icon: Clock,
  },
]

const ALL_GOOD: PageStat[] = [
  STATS[0],
  { label: "Need attention", value: 0, tone: "good" },
  STATS[2],
]

const meta = preview.meta({
  component: PageStats,
  args: { stats: STATS },
  // Icons cannot be edited as raw data
  argTypes: { stats: { control: false } },
})

/** A count that needs attention shows in red with an alert icon. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Need attention")).toBeVisible()
  },
})

/** Nothing needs attention: a check icon instead. */
export const AllGood = meta.story({ args: { stats: ALL_GOOD } })

/** A result that needs a look but works shows in amber, like its status badge. */
export const Attention = meta.story({
  args: { stats: [{ label: "Result", value: "Partial", tone: "attention" }] },
})

/** While values load: placeholder shapes in their place. */
export const Loading = meta.story({
  args: {
    stats: STATS.map((s) => ({ ...s, value: undefined, note: undefined })),
  },
})
