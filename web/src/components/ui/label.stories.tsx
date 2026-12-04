import preview from "../../../.storybook/preview"
import { Input } from "./input"
import { Label } from "./label"

const meta = preview.meta({
  component: Label,
  args: { children: "Name", htmlFor: "label-name" },
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-2">
      <Label {...args} />
      <Input id="label-name" defaultValue="sonarr-main" />
    </div>
  ),
})

export const WithField = meta.story()
