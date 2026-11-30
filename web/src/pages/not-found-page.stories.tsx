import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { NAV } from "@/navigation"

import { NotFoundPage } from "./not-found-page"

const meta = {
  component: NotFoundPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} currentHref="/foo">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
} satisfies Meta<typeof NotFoundPage>

export default meta
type Story = StoryObj<typeof meta>

/** An address that is no page: the frame stays, and a link leads to Instances. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Page not found" })
    ).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Go to Instances" })
    ).toHaveAttribute("href", "/instances")
  },
}
