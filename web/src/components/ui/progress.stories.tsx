import preview from "../../../.storybook/preview"
import { Progress } from "./progress"

const meta = preview.meta({
  component: Progress,
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  args: { "aria-label": "Sync progress" },
  argTypes: { value: { control: { type: "range", min: 0, max: 100 } } },
})

export const Partial = meta.story({ args: { value: 40 } })

export const Complete = meta.story({ args: { value: 100 } })
