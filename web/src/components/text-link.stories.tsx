import { expect } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { TextLink } from "./text-link"

const meta = preview.meta({
  component: TextLink,
  decorators: [withStoryRouter],
  render: () => <TextLink to="/instances">Manage instances</TextLink>,
})

/**
 * A link to another page: sea green with an underline on hover, and a tap area of at least 28
 * pixels, 44 on touch screens, that leaves the text where it is.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: "Manage instances" })
    await expect(link).toHaveAttribute("href", "/instances")
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(24)
  },
})
