import { Eye, Plus, RefreshCw } from "lucide-react"
import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { Button } from "./ui/button"
import { TooltipProvider } from "./ui/tooltip"
import { PageHeader } from "./page-header"

const meta = preview.meta({
  component: PageHeader,
  args: { title: "Overview" },
  // Buttons cannot be edited as raw data
  argTypes: { actions: { control: false } },
})

/** Most pages: the title alone. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Overview" })
    ).toBeVisible()
  },
})

/** Facts sit in one line under the title; a status fact takes its badge's color and icon. */
export const WithFacts = meta.story({
  args: {
    facts: [
      { text: "4 instances" },
      { text: "Nothing needs attention", tone: "good" },
      { text: "next sync", value: "5:00 PM" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nothing needs attention")).toBeVisible()
    await expect(canvas.getByText("5:00 PM")).toBeVisible()
  },
})

/** A sync's result fact marks warnings or notes the sync reported with an icon after it. */
export const WithOutcomes = meta.story({
  args: {
    title: "Sync results",
    facts: [
      {
        text: "Succeeded",
        tone: "good",
        outcomes: { error: 0, warning: 1, info: 2 },
      },
      { text: "finished 6 days ago" },
      { text: "3 instances" },
    ],
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("img", { name: "1 warning, 2 notes" })
    ).toBeVisible()
  },
})

/** While their data loads: a placeholder shape for each fact. */
export const FactsLoading = meta.story({
  args: { facts: [{ loading: true }, { loading: true }] },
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
