import { LoaderCircle, RefreshCw } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Button } from "./button"

const meta = preview.meta({
  component: Button,
  args: { children: "Sync now" },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "outline",
        "secondary",
        "ghost",
        "destructive",
        "link",
      ],
    },
    size: { control: "select", options: ["default", "sm", "xs"] },
  },
})

export const Default = meta.story()

export const Small = meta.story({ args: { size: "sm" } })

export const ExtraSmall = meta.story({ args: { size: "xs" } })

export const Outline = meta.story({ args: { variant: "outline" } })

export const Secondary = meta.story({ args: { variant: "secondary" } })

export const Ghost = meta.story({ args: { variant: "ghost" } })

export const Destructive = meta.story({
  args: { variant: "destructive", children: "Delete instance" },
})

export const Link = meta.story({ args: { variant: "link" } })

export const Disabled = meta.story({ args: { disabled: true } })

export const WithIcon = meta.story({
  args: {
    children: (
      <>
        <RefreshCw /> Sync now
      </>
    ),
  },
})

export const Running = meta.story({
  args: {
    disabled: true,
    children: (
      <>
        <LoaderCircle className="animate-spin" /> Syncing
      </>
    ),
  },
})
