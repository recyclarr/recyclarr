import { Clock, Eye, Plus, RefreshCw, Server } from "lucide-react"
import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { Button } from "./ui/button"
import { PageHeader } from "./page-header"
import { PageStats } from "./page-stats"

const meta = preview.meta({
  component: PageHeader,
  args: { title: "Overview" },
  // Buttons and stats cannot be edited as raw data
  argTypes: { actions: { control: false }, children: { control: false } },
})

/** Most pages: the title alone. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Overview" })
    ).toBeVisible()
  },
})

/** Stats sit under the title, above the line. */
export const WithStats = meta.story({
  args: {
    children: (
      <PageStats
        stats={[
          { label: "Instances", value: 4, icon: Server },
          { label: "Need attention", value: 2, tone: "bad" },
          {
            label: "Next sync",
            value: "6:00 PM",
            note: "last 3 hours ago",
            icon: Clock,
          },
        ]}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Need attention")).toBeVisible()
  },
})

/** A page's main actions sit on the right and wrap below the title on narrow screens. */
export const WithActions = meta.story({
  args: {
    title: "Instances",
    actions: (
      <>
        <Button variant="outline">
          <RefreshCw /> Sync all
        </Button>
        <Button>
          <Plus /> Add instance
        </Button>
      </>
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Add instance" })
    ).toBeVisible()
  },
})

/** A quiet tag beside the title marks a mode that changes how to read the whole page. */
export const WithLabel = meta.story({
  args: { title: "Sync results", label: { text: "Preview", icon: Eye } },
  argTypes: { label: { control: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Preview")).toBeVisible()
  },
})

/** Only for a page whose title alone does not say what it covers. */
export const WithDescription = meta.story({
  args: {
    title: "Custom format scores",
    description: "Scores per quality profile, after your overrides.",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Scores per quality profile, after your overrides.")
    ).toBeVisible()
  },
})
