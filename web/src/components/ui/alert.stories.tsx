import type { Meta, StoryObj } from "@storybook/react-vite"
import { CircleAlert, TriangleAlert } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "./alert"

const meta = {
  component: Alert,
  parameters: {
    docs: {
      description: {
        component: [
          "A message about the whole page or section, shown above its content. Use `default`",
          "for information the user should notice, and `destructive` for errors that stop",
          "the page from working. Errors about one field go under that field instead.",
        ].join(" "),
      },
    },
  },
  argTypes: {
    variant: { control: "select", options: ["default", "destructive"] },
    // Alert content is markup, which cannot be edited as raw data
    children: { control: false },
  },
} satisfies Meta<typeof Alert>

export default meta
type Story = StoryObj<typeof meta>

export const Notice: Story = {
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
}

export const Blocking: Story = {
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
}
