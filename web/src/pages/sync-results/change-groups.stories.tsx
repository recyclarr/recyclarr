import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
import { ChangeGroups } from "./change-groups"
import { resourceTypeView } from "./story-fixtures"

const meta = preview.meta({
  component: ChangeGroups,
  args: {
    title: "Custom Formats",
    changes: resourceTypeView("radarr-4k", "customFormats").changes,
    preview: false,
  },
})

/** Created, updated, and deleted items, each group with its count. */
export const Default = meta.story()

/** Changed quality profiles name what changed inside them. */
export const ProfileDetail = meta.story({
  args: {
    title: "Quality Profiles",
    changes: resourceTypeView("sonarr-main", "qualityProfiles").changes,
  },
})

/** 10 items pass 8 lines, so they split evenly into two columns of 5 on a wide screen. */
export const TwoColumns = meta.story({
  args: {
    changes: resourceTypeView("sonarr-main", "customFormats").changes.slice(
      0,
      10
    ),
  },
})

/**
 * 58 created items: three columns on a wide screen, the first 12 lines with Show more, and a
 * filter box.
 */
export const LongList = meta.story({
  args: { changes: resourceTypeView("sonarr-main", "customFormats").changes },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(36)
  },
})

/** Show more reveals the rest of a group, and the filter box narrows every group. */
export const LongListFiltered = meta.story({
  tags: ["behavior"],
  args: { changes: resourceTypeView("sonarr-main", "customFormats").changes },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Show 22 more: Created" })
    )
    await expect(canvas.getAllByRole("listitem")).toHaveLength(58)
    await userEvent.type(
      canvas.getByLabelText("Filter Custom Formats by name"),
      "repack"
    )
    await expect(canvas.getAllByRole("listitem")).toHaveLength(3)
  },
})

/** A preview words each group as what the sync would do. */
export const Preview = meta.story({ args: { preview: true } })
