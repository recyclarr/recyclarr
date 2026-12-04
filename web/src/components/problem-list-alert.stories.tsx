import { fn } from "storybook/test"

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
          "Custom formats failed; quality profiles did not run because custom formats did not sync.",
      },
      {
        id: "radarr-main",
        subject: "radarr-main",
        message: "Quality sizes partly synced.",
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
