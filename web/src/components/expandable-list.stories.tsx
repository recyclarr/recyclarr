import { expect, userEvent } from "storybook/test"

import preview from "../../.storybook/preview"
import { CountLine } from "./count-line"
import { ExpandableList } from "./expandable-list"

const meta = preview.meta({
  component: ExpandableList,
  args: {
    label: "radarr-4k resource types",
    level: 3,
    items: [
      {
        key: "cf",
        title: "Custom Formats",
        line: <CountLine counts={[{ text: "6 created" }]} />,
        details: <p>HDR10+ Boost, DV HDR10+ Boost, and 4 more</p>,
      },
      {
        key: "qp",
        title: "Quality Profiles",
        line: <CountLine counts={[{ text: "1 error", tone: "bad" }]} />,
        details: (
          <p>HD Bluray + WEB: the upgrade-until quality is not allowed.</p>
        ),
      },
      {
        key: "qs",
        title: "Quality Sizes",
        line: <span className="text-muted-foreground">No changes</span>,
      },
    ],
  },
  argTypes: { items: { control: false } },
})

/** Every section starts open; one with nothing to list is a plain row. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    for (const title of [/^Custom Formats/, /^Quality Profiles/]) {
      await expect(canvas.getByRole("button", { name: title })).toHaveAttribute(
        "aria-expanded",
        "true"
      )
    }
    await expect(
      canvas.queryByRole("button", { name: /^Quality Sizes/ })
    ).toBeNull()
  },
})

/** Collapse all closes every section, then is dimmed. */
export const Collapsed = meta.story({
  play: async ({ canvas }) => {
    const collapse = canvas.getByRole("button", {
      name: "Collapse all radarr-4k resource types",
    })
    await userEvent.click(collapse)
    await expect(
      canvas.getByRole("button", { name: /^Custom Formats/ })
    ).toHaveAttribute("aria-expanded", "false")
    await expect(collapse).toBeDisabled()
  },
})

/** With one section that opens, there is no Collapse all; the section does the same. */
export const OneSection = meta.story({
  args: {
    items: [
      {
        key: "cf",
        title: "Custom Formats",
        details: <p>HDR10+ Boost</p>,
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: /Collapse all/ })
    ).toBeNull()
  },
})
