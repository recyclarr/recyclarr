import { AlignCenter, AlignLeft, AlignRight } from "lucide-react"

import preview from "../../../.storybook/preview"
import { ToggleGroup, ToggleGroupItem } from "./toggle-group"

const meta = preview.meta({
  component: ToggleGroup,
  args: { type: "single", defaultValue: "left", "aria-label": "Alignment" },
  render: (args) => (
    <ToggleGroup {...args}>
      <ToggleGroupItem value="left" aria-label="Left">
        <AlignLeft />
      </ToggleGroupItem>
      <ToggleGroupItem value="center" aria-label="Center">
        <AlignCenter />
      </ToggleGroupItem>
      <ToggleGroupItem value="right" aria-label="Right">
        <AlignRight />
      </ToggleGroupItem>
    </ToggleGroup>
  ),
})

export const Single = meta.story()

export const Outline = meta.story({ args: { variant: "outline", spacing: 0 } })

export const Disabled = meta.story({ args: { disabled: true } })
