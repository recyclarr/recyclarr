import type { Meta, StoryObj } from "@storybook/react-vite"

import { Label } from "./label"
import { SecretInput } from "./secret-input"

const meta = {
  component: SecretInput,
  parameters: {
    docs: {
      description: {
        component: [
          "A text field for a secret, such as an API key. The value shows as dots; the eye",
          "button shows or hides it. Pair it with a `Label` like `Input`, and set `secretName`",
          "to name the secret in the button label.",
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
  render: (args) => (
    <>
      <Label htmlFor="api-key">API key</Label>
      <SecretInput id="api-key" {...args} />
    </>
  ),
  args: {
    secretName: "API key",
    defaultValue: "3f2b9c7d1e8a4b6c9d0e2f4a6b8c0d1e",
  },
} satisfies Meta<typeof SecretInput>

export default meta
type Story = StoryObj<typeof meta>

export const Hidden: Story = {}

export const Shown: Story = { args: { defaultShown: true } }

export const Invalid: Story = {
  render: (args) => (
    <>
      <Label htmlFor="api-key">API key</Label>
      <SecretInput
        id="api-key"
        aria-invalid
        aria-describedby="api-key-error"
        {...args}
      />
      <p id="api-key-error" className="text-sm text-destructive">
        Enter the API key
      </p>
    </>
  ),
  args: { defaultValue: "" },
}
