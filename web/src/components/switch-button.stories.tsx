import { expect, screen, userEvent, within } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"
import { shown } from "@/lib/story-queries"

import preview from "../../.storybook/preview"
import { SwitchButton } from "./switch-button"

const meta = preview.meta({
  component: SwitchButton,
  parameters: { docs: { story: { inline: false, height: "240px" } } },
  decorators: [withStoryRouter],
  args: {
    kind: "profile",
    current: "HD Bluray + WEB",
    items: [
      { name: "HD Bluray + WEB", href: "/hd" },
      { name: "UHD Bluray + WEB", href: "/uhd" },
      { name: "Kids 720p", href: "/kids" },
    ],
  },
})

/** The list marks the item on the page. */
export const Open = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Switch profile" })
    )
    const menu = within(await shown(screen.findByRole("menu")))
    await expect(
      menu.getByRole("menuitem", { name: "HD Bluray + WEB" })
    ).toHaveAttribute("aria-current", "page")
    const other = menu.getByRole("menuitem", { name: "UHD Bluray + WEB" })
    await expect(other).not.toHaveAttribute("aria-current")
    await expect(other).toHaveAttribute("href", "/uhd")
  },
})
