import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { ProviderDataLoading } from "./provider-data-loading"

const meta = preview.meta({ component: ProviderDataLoading })

/** The hopping logo, with what the page waits for announced to screen readers. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Loading guides and templates"
    )
  },
})
