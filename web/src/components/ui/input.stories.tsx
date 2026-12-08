import preview from "../../../.storybook/preview"
import { Input } from "./input"
import { Label } from "./label"

const meta = preview.meta({
  component: Input,
  decorators: [
    (Story) => (
      <div className="flex max-w-sm flex-col gap-2">
        <Story />
      </div>
    ),
  ],
})

export const WithLabel = meta.story({
  render: (args) => (
    <>
      <Label htmlFor="name">Name</Label>
      <Input id="name" {...args} />
    </>
  ),
  args: { defaultValue: "sonarr-anime" },
})

export const Placeholder = meta.story({
  ...WithLabel.input,
  args: { placeholder: "sonarr-main" },
})

export const Invalid = meta.story({
  render: (args) => (
    <>
      <Label htmlFor="url">Base URL</Label>
      <Input id="url" aria-invalid aria-describedby="url-error" {...args} />
      <p id="url-error" className="text-sm text-destructive">
        Start the URL with http:// or https://
      </p>
    </>
  ),
  args: { defaultValue: "sonarr:8989" },
})

export const Disabled = meta.story({
  ...WithLabel.input,
  args: { defaultValue: "sonarr-main", disabled: true },
})

/**
 * A value the user can read, select, and copy but not change, such as a setting that comes from
 * a YAML file. It shows a faded lock at its right end. Unlike `disabled`, it is not dimmed and
 * stays focusable.
 */
export const ReadOnly = meta.story({
  ...WithLabel.input,
  args: { defaultValue: "sonarr-main", readOnly: true },
})
