import preview from "../../../.storybook/preview"
import { Separator } from "./separator"

const meta = preview.meta({
  component: Separator,
})

export const Horizontal = meta.story({
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-3 text-sm">
      Instances
      <Separator {...args} />
      Settings
    </div>
  ),
})

export const Labeled = meta.story({
  args: { label: "or" },
  render: (args) => (
    <div className="flex max-w-sm flex-col gap-3 text-sm">
      Sign in with a password
      <Separator {...args} />
      Sign in with single sign-on
    </div>
  ),
})

export const Vertical = meta.story({
  args: { orientation: "vertical" },
  render: (args) => (
    <div className="flex h-5 items-center gap-3 text-sm">
      Sonarr
      <Separator {...args} />
      Radarr
    </div>
  ),
})
