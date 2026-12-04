import { RefreshCw } from "lucide-react"

import preview from "../../../.storybook/preview"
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

const meta = preview.meta({
  component: Card,
  // Card content is markup, which cannot be edited as raw data
  argTypes: { children: { control: false } },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
})

export const Complete = meta.story({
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
})

export const ContentOnly = meta.story({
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
})
