import preview from "../../../.storybook/preview"
import { ProblemBoxes } from "./problem-boxes"
import { resourceTypeView } from "./story-fixtures"

const meta = preview.meta({
  component: ProblemBoxes,
  render: (args) => (
    <div className="flex flex-col gap-4">
      <ProblemBoxes {...args} />
    </div>
  ),
  args: {
    problems: resourceTypeView("radarr-4k", "qualityProfiles").problems,
    level: 3,
  },
})

/** An error, a warning, and a note, each in a box of its severity. */
export const Default = meta.story()
