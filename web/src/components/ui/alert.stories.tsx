import { TriangleAlert } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Alert, AlertDescription, AlertTitle } from "./alert"

const meta = preview.meta({
  component: Alert,
  argTypes: {
    // Alert content is markup, which cannot be edited as raw data
    children: { control: false },
  },
})

export const Default = meta.story({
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
