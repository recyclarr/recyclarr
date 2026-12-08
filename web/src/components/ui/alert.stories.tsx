import { CircleAlert, TriangleAlert } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Alert, AlertDescription, AlertTitle } from "./alert"

const meta = preview.meta({
  component: Alert,
  argTypes: {
    variant: { control: "select", options: ["default", "destructive"] },
    // Alert content is markup, which cannot be edited as raw data
    children: { control: false },
  },
})

export const Notice = meta.story({
  args: {
    children: (
      <>
        <TriangleAlert />
        <AlertTitle>The guide renamed 2 custom formats</AlertTitle>
        <AlertDescription>
          The next sync updates their names in radarr-main.
        </AlertDescription>
      </>
    ),
  },
})

export const Blocking = meta.story({
  args: {
    variant: "destructive",
    children: (
      <>
        <CircleAlert />
        <AlertTitle>Cannot reach radarr-4k</AlertTitle>
        <AlertDescription>
          Check the base URL and API key in the instance settings.
        </AlertDescription>
      </>
    ),
  },
})
