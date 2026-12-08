import { Bold } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Toggle } from "./toggle"

const meta = preview.meta({
  component: Toggle,
  args: { "aria-label": "Bold", children: <Bold /> },
  argTypes: { children: { control: false } },
})

export const Pressed = meta.story({ args: { defaultPressed: true } })

export const NotPressed = meta.story()

export const Outline = meta.story({ args: { variant: "outline" } })

export const Disabled = meta.story({ args: { disabled: true } })
