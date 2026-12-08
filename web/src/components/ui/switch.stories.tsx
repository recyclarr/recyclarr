import preview from "../../../.storybook/preview"
import { Label } from "./label"
import { Switch } from "./switch"

const meta = preview.meta({
  component: Switch,
  render: (args) => (
    <div className="flex max-w-sm items-center justify-between gap-4">
      <Label htmlFor="delete">Delete custom formats not in config</Label>
      <Switch id="delete" {...args} />
    </div>
  ),
})

export const On = meta.story({ args: { defaultChecked: true } })

export const Off = meta.story()

export const Disabled = meta.story({ args: { disabled: true } })
