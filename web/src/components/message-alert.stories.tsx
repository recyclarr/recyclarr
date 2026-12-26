import { expect, fn } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { MessageAlert } from "./message-alert"

const meta = preview.meta({
  component: MessageAlert,
})

/** Problems that stay until fixed: no Dismiss button. */
export const Default = meta.story({
  args: {
    title: "Cannot read 2 configuration files",
    messages: [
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

/** One failure, told in one sentence. */
export const SingleMessage = meta.story({
  args: {
    title: "radarr-4k: delete failed",
    messages: [
      "Cannot reach the Recyclarr server. Check that it runs, then try again.",
    ],
  },
})

/** A result the user can dismiss, with each kind of reason. */
export const Dismissible = meta.story({
  args: {
    title: "4 instances did not sync",
    onDismiss: fn(),
    messages: [
      {
        id: "sonarr-main",
        subject: "sonarr-main",
        message: "The server rejected the API key.",
      },
      {
        id: "radarr-main",
        subject: "radarr-main",
        message: "Custom Formats failed; Quality Sizes partly synced.",
      },
      {
        id: "radarr-4k",
        subject: "radarr-4k",
        message: "Did not finish.",
      },
      {
        id: "all",
        subject: "All instances",
        message:
          "Cannot reach the Recyclarr server. Check that it runs, then try again.",
      },
    ],
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }))
    await expect(args.onDismiss).toHaveBeenCalled()
  },
})

/** Lines that end with a link to more detail; a line without one has nothing more to show. */
export const WithLinks = meta.story({
  decorators: [withStoryRouter],
  args: {
    title: "2 instances did not sync",
    onDismiss: fn(),
    messages: [
      {
        id: "sonarr-main",
        subject: "sonarr-main",
        message: "The server rejected the API key.",
        link: { label: "Details", to: "/instances" },
      },
      {
        id: "radarr-main",
        subject: "radarr-main",
        message: "Custom Formats failed.",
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

const LOAD_FAILED = {
  title: "Cannot load instances",
  messages: [
    "Cannot reach the Recyclarr server. Check that it runs, then try again.",
  ],
  onRetry: fn(),
}

/** A request that failed: Try again asks once more. */
export const Retry = meta.story({
  args: LOAD_FAILED,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expect(args.onRetry).toHaveBeenCalled()
  },
})

/** While the retry runs, its button is disabled and spins. */
export const Retrying = meta.story({
  args: { ...LOAD_FAILED, retrying: true },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Try again" })
    ).toBeDisabled()
  },
})

const CRON_GUIDE = {
  title: "v9.0 upgrade guide",
  url: "https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule",
}

/**
 * Problems that need a look but break nothing, each a whole sentence with no item to name. A
 * documentation page reads as its title after the message, never as a raw URL, and opens in a new
 * tab.
 */
export const Warning = meta.story({
  args: {
    title: "2 server warnings",
    severity: "warning",
    messages: [
      {
        id: "setting",
        message:
          "settings.yml uses the deprecated setting `repositories`. Use `resource_providers` instead.",
      },
      {
        id: "env",
        message:
          "CRON_SCHEDULE is no longer used; set `server.schedule.cron` in settings.yml instead.",
        docs: [CRON_GUIDE],
      },
    ],
  },
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: CRON_GUIDE.title })
    await expect(link).toHaveAttribute("href", CRON_GUIDE.url)
    await expect(link).toHaveAttribute("target", "_blank")
    await expect(canvas.queryByText(/https:/)).toBeNull()
  },
})

/**
 * A line with several documentation pages and a link to more detail in the app: the pages come
 * first, then the app link.
 */
export const DocsAndDetails = meta.story({
  decorators: [withStoryRouter],
  args: {
    title: "1 instance did not sync",
    onDismiss: fn(),
    messages: [
      {
        id: "sonarr-anime",
        subject: "sonarr-anime",
        message:
          "The `quality_profiles` element under `custom_formats` has been renamed to `assign_scores_to`.",
        docs: [
          {
            title: "v8.0 upgrade guide",
            url: "https://recyclarr.dev/guide/upgrade-guide/v8.0/#assign-scores-to",
          },
          {
            title: "Custom formats reference",
            url: "https://recyclarr.dev/reference/configuration/custom-formats/",
          },
        ],
        link: { label: "Details", to: "/instances" },
      },
    ],
  },
  play: async ({ canvas }) => {
    const links = canvas.getAllByRole("link")
    await expect(links.map((l) => l.textContent)).toEqual([
      "v8.0 upgrade guide",
      "Custom formats reference",
      "Details",
    ])
  },
})

/**
 * Part of what the user opened the page to read: the title is a heading, and screen readers do not
 * announce the alert. A line that stands for many items has a Show list button.
 */
export const WithListAndHeading = meta.story({
  args: {
    title: "3 notes",
    severity: "info",
    headingLevel: 3,
    messages: [
      {
        id: "adopted",
        message:
          "Recyclarr now manages 2 custom formats that already existed in Radarr.",
        list: {
          title: "Custom formats Recyclarr now manages",
          description: "radarr-4k",
          columns: [
            { heading: "Name" },
            { heading: "Radarr ID", numeric: true },
          ],
          rows: [
            { key: "br-disk", cells: ["BR-DISK", 12] },
            { key: "lq", cells: ["LQ", 14] },
          ],
        },
      },
      {
        id: "profile",
        subject: "Remux + WEB 2160p",
        message:
          "A quality profile that already existed in Radarr is now managed by Recyclarr.",
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 3, name: "3 notes" })
    ).toBeVisible()
    await expect(canvas.queryByRole("alert")).toBeNull()
  },
})

/** A notice that is not a problem. */
export const Info = meta.story({
  args: {
    title: "Your session ended",
    severity: "info",
    messages: ["Sign in again to continue."],
  },
})
