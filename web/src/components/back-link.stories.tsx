import { expect, fn } from "storybook/test"

import preview from "../../.storybook/preview"
import { BackLink } from "./back-link"

const meta = preview.meta({
  component: BackLink,
  args: { title: "Overview", href: "/overview", onBack: fn() },
})

/** Names the page the user came from; a click goes back instead of opening the address. */
export const Default = meta.story({
  play: async ({ canvas, args, userEvent }) => {
    const link = canvas.getByRole("link", { name: "Back to Overview" })
    await expect(link).toHaveAttribute("href", "/overview")
    await userEvent.click(link)
    await expect(args.onBack).toHaveBeenCalled()
  },
})
