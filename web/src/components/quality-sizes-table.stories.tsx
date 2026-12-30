import { expect } from "storybook/test"

import {
  MOVIE_SIZES,
  MOVIE_SIZES_CHANGED,
  MOVIE_SIZES_RATIO,
} from "@/lib/sample-sizes"

import preview from "../../.storybook/preview"
import { QualitySizesTable } from "./quality-sizes-table"

const meta = preview.meta({
  component: QualitySizesTable,
  args: { sizes: MOVIE_SIZES },
})

export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("cell", { name: "Bluray-1080p" })
    ).toBeVisible()
    await expect(canvas.queryByText(/^Default:/)).toBeNull()
  },
})

/** A size that a YAML file changes shows the guide's under it. */
export const Changed = meta.story({
  args: { sizes: MOVIE_SIZES_CHANGED },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Default: 12.5")).toBeVisible()
    await expect(canvas.getByText("Default: 2000")).toBeVisible()
  },
})

/** Syncs leave a quality alone when a YAML file sets limits that contradict each other. */
export const QualitySkipped = meta.story({
  args: {
    sizes: {
      ...MOVIE_SIZES_CHANGED,
      qualities: MOVIE_SIZES_CHANGED.qualities.map((quality) =>
        quality.name === "Bluray-1080p"
          ? {
              ...quality,
              max: { value: 300, guideValue: 2000 },
              skipReason: "qualitySizePreferredGreaterThanMaximum",
            }
          : quality
      ),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Max too low")).toBeVisible()
  },
})

/** The ratio explains every preferred size, so none of them shows the guide's. */
export const PreferredRatio = meta.story({
  args: { sizes: MOVIE_SIZES_RATIO },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Preferred ratio")).toHaveValue("0.5")
    await expect(canvas.queryByText(/^Default:/)).toBeNull()
  },
})
