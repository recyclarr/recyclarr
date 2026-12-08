import { expect, fn } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { ProblemListAlert } from "./problem-list-alert"

const meta = preview.meta({
  component: ProblemListAlert,
})

/** Problems that stay until fixed: no Dismiss button. */
export const Default = meta.story({
  args: {
    title: "Cannot read 2 configuration files",
    problems: [
      {
        id: "broken",
        subject: "configs/broken.yml",
        message: "Mapping values are not allowed here (line 4, column 12)",
      },
      {
        id: "4k",
        subject: "configs/4k.yml",
        message: "Access to the path is denied",
      },
    ],
  },
})

/** Sync results the user can dismiss, with each kind of reason. */
export const Dismissible = meta.story({
  args: {
    title: "Some instances did not sync",
    onDismiss: fn(),
    problems: [
      {
        id: "sonarr-main",
        subject: "sonarr-main",
        message:
          "Custom Formats failed; Quality Profiles did not run because Custom Formats did not sync.",
      },
      {
        id: "radarr-main",
        subject: "radarr-main",
        message: "Quality Sizes partly synced.",
      },
      {
        id: "radarr-4k",
        subject: "radarr-4k",
        message: "The sync stopped before radarr-4k finished.",
      },
      {
        id: "sonarr-anime",
        subject: "sonarr-anime",
        message:
          "An unexpected error stopped the sync. The server log has the details under reference 7f3a9c2e.",
      },
      {
        id: "all",
        subject: "All instances",
        message:
          "Cannot reach the Recyclarr server. Check that it runs, then try again.",
      },
    ],
  },
})

/** Lines that end with a link to more detail; a line without one has nothing more to show. */
export const WithLinks = meta.story({
  decorators: [withStoryRouter],
  args: {
    title: "Some instances did not sync",
    onDismiss: fn(),
    problems: [
      {
        id: "sonarr-main",
        subject: "sonarr-main",
        message: "Custom Formats failed.",
        link: { label: "Details", to: "/instances" },
      },
      {
        id: "radarr-main",
        subject: "radarr-main",
        message: "Quality Sizes partly synced.",
        link: { label: "Details", to: "/instances" },
      },
      {
        id: "all",
        subject: "All instances",
        message: "Another sync is already running. Try again when it ends.",
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Details for sonarr-main" })
    ).toHaveAttribute("href", "/instances")
    await expect(canvas.getAllByRole("link")).toHaveLength(2)
  },
})

/** Problems that need a look but break nothing, each a whole sentence with no item to name. */
export const Warning = meta.story({
  args: {
    title: "2 server warnings",
    severity: "warning",
    problems: [
      {
        id: "setting",
        message:
          "settings.yml uses the deprecated setting `repositories`. Use `resource_providers` instead.",
      },
      {
        id: "env",
        message:
          "CRON_SCHEDULE is no longer used; set `server.schedule.cron` in settings.yml instead. See https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule",
      },
    ],
  },
})
