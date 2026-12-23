import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
import { InlineMarkdown } from "./inline-markdown"

const meta = preview.meta({
  component: InlineMarkdown,
  args: {
    text: "The `repositories` setting has been removed. Use `resource_providers` instead.",
  },
})

/** Code spans, such as setting names, render as code. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByText("repositories").tagName).toBe("CODE")
  },
})

/** A bare URL becomes a link that opens in a new tab. */
export const WithLink = meta.story({
  args: {
    text: "CRON_SCHEDULE is no longer used; set `server.schedule.cron` in settings.yml instead. See https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link")).toHaveAttribute("target", "_blank")
  },
})

/** HTML in the text shows as text, never as markup. */
export const RawHtml = meta.story({
  tags: ["behavior"],
  args: { text: "Instance <b>radarr-4k</b> is left out of syncs." },
  play: async ({ canvas, canvasElement }) => {
    await expect(
      canvas.getByText("Instance <b>radarr-4k</b> is left out of syncs.")
    ).toBeVisible()
    await expect(canvasElement.querySelector("b")).toBeNull()
  },
})
