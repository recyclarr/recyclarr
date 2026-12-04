import { CircleAlert, CircleCheck } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Badge } from "./badge"

const meta = preview.meta({
  component: Badge,
  args: { children: "Healthy" },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "secondary",
        "destructive",
        "outline",
        "ghost",
        "link",
      ],
    },
  },
})

export const Success = meta.story({
  args: {
    children: (
      <>
        <CircleCheck /> Synced
      </>
    ),
  },
})

export const Failure = meta.story({
  args: {
    variant: "destructive",
    children: (
      <>
        <CircleAlert /> Failed
      </>
    ),
  },
})

export const Neutral = meta.story({
  args: { variant: "secondary", children: "Skipped" },
})

export const Quiet = meta.story({ args: { variant: "outline" } })
