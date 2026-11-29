import type { Meta, StoryObj } from "@storybook/react-vite"
import { RefreshCw } from "lucide-react"

import { Badge } from "./badge"
import { Button } from "./button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card"

const meta = {
  component: Card,
  parameters: {
    docs: {
      description: {
        component: [
          "Groups related content on a page. The header holds a title, an optional",
          "description, and an optional `CardAction` (top right, for a status or a small",
          "action). Actions for the whole card go in `CardFooter`.",
        ].join(" "),
      },
    },
  },
  // Card content is markup, which cannot be edited as raw data
  argTypes: { children: { control: false } },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>

export default meta
type Story = StoryObj<typeof meta>

export const Complete: Story = {
  args: {
    children: (
      <>
        <CardHeader>
          <CardTitle>sonarr-main</CardTitle>
          <CardDescription>Sonarr v4</CardDescription>
          <CardAction>
            <Badge variant="outline">Healthy</Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="text-sm">Last sync 5 minutes ago</CardContent>
        <CardFooter>
          <Button variant="outline" size="sm">
            <RefreshCw /> Sync now
          </Button>
        </CardFooter>
      </>
    ),
  },
}

export const ContentOnly: Story = {
  args: {
    children: (
      <>
        <CardHeader>
          <CardTitle>Last sync</CardTitle>
          <CardDescription>Today at 14:02</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">No changes.</CardContent>
      </>
    ),
  },
}
