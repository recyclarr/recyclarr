import preview from "../../../.storybook/preview"
import { Label } from "./label"
import { SecretInput } from "./secret-input"

const meta = preview.meta({
  component: SecretInput,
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
})

export const Hidden = meta.story()

export const Shown = meta.story({ args: { defaultShown: true } })

export const Invalid = meta.story({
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
})
