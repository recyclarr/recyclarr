import { expect } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../.storybook/preview"
import { NotFoundPage } from "./not-found-page"

const meta = preview.meta({
  component: NotFoundPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} home={HOME} currentHref="/foo">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

/** An address that is no page: the frame stays, and a link leads to Overview. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Go to Overview" })
    ).toHaveAttribute("href", "/overview")
  },
})
