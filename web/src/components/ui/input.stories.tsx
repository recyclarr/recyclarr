import type { Meta, StoryObj } from "@storybook/react-vite"

import { Input } from "./input"
import { Label } from "./label"

const meta = {
  component: Input,
  parameters: {
    docs: {
      description: {
        component: [
          "A one-line text field. Always pair it with a `Label` linked by `htmlFor` and `id`.",
          "For an invalid value, set `aria-invalid` and show the error text under the field",
          "with `text-destructive`.",
        ].join(" "),
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="flex max-w-sm flex-col gap-2">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Input>

export default meta
type Story = StoryObj<typeof meta>

export const WithLabel: Story = {
  render: (args) => (
    <>
      <Label htmlFor="name">Name</Label>
      <Input id="name" {...args} />
    </>
  ),
  args: { defaultValue: "sonarr-anime" },
}

export const Placeholder: Story = {
  ...WithLabel,
  args: { placeholder: "sonarr-main" },
}

export const Invalid: Story = {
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
}

export const Disabled: Story = {
  ...WithLabel,
  args: { defaultValue: "sonarr-main", disabled: true },
}

/**
 * A value the user can read, select, and copy but not change, such as a setting that comes from
 * a YAML file. It shows a faded lock at its right end. Unlike `disabled`, it is not dimmed and
 * stays focusable.
 */
export const ReadOnly: Story = {
  ...WithLabel,
  args: { defaultValue: "sonarr-main", readOnly: true },
}
