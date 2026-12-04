import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react"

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
        "success",
        "warning",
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
    variant: "success",
    children: (
      <>
        <CircleCheck /> Synced
      </>
    ),
  },
})

export const Warning = meta.story({
  args: {
    variant: "warning",
    children: (
      <>
        <TriangleAlert /> Partial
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

export const Solid = meta.story({ args: { children: "New" } })
