import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import { Input } from "./input"
import { Select, SelectContent, SelectTrigger, SelectValue } from "./select"
import { Toggle } from "./toggle"

const SIZES = ["default", "sm"] as const

/** Every kind of button and field side by side, one row for each size. */
function ControlSizes() {
  return (
    <div className="flex flex-col gap-4">
      {SIZES.map((size) => (
        <div
          key={size}
          role="group"
          aria-label={size}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            size={size}
            aria-label={`Name, ${size}`}
            defaultValue="sonarr-main"
            className="w-32"
          />
          <Select>
            <SelectTrigger size={size} aria-label={`Service, ${size}`}>
              <SelectValue placeholder="Pick a service" />
            </SelectTrigger>
            <SelectContent />
          </Select>
          <Toggle size={size} variant="outline">
            Dark
          </Toggle>
          <Button size={size} variant="outline">
            Cancel
          </Button>
          <Button size={size}>Save</Button>
        </div>
      ))}
      <div role="group" aria-label="xs" className="flex">
        <Button size="xs" variant="ghost">
          Collapse all
        </Button>
      </div>
    </div>
  )
}

const meta = preview.meta({ component: ControlSizes })

/** Controls of one size share one height, and all of them are 44 pixels high on touch screens. */
export const Default = meta.story({
  // Also runs in the touch project of vitest.config.ts
  tags: ["touch"],
  play: async ({ canvas }) => {
    const touch = matchMedia("(any-pointer: coarse)").matches
    const heights = { default: 40, sm: 32, xs: 24 }
    for (const [size, height] of Object.entries(heights)) {
      const row = canvas.getByRole("group", { name: size })
      for (const control of row.querySelectorAll("button, input")) {
        await expect(control.getBoundingClientRect().height).toBe(
          touch ? 44 : height
        )
      }
    }
  },
})
