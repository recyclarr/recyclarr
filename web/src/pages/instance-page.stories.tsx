import { expect, fn, waitFor } from "storybook/test"

import {
  LAST_JOB_ID,
  RADARR_4K,
  RADARR_4K_DISABLED,
  RADARR_MAIN,
  RADARR_MAIN_RENAMED,
  SONARR_MAIN,
  SONARR_MAIN_REJECTED,
} from "@/lib/sample-instances"
import { inApp, PAGE_PARAMETERS, ready } from "@/lib/story-config"

import preview from "../../.storybook/preview"
import { InstancePage, type ConfigSummary } from "./instance-page"

const SUMMARY: ConfigSummary = {
  qualityProfiles: 4,
  customFormats: 33,
  qualitySizes: "movie",
  naming: true,
  propersAndRepacks: true,
}

const UNSET: ConfigSummary = {
  qualityProfiles: 0,
  customFormats: 0,
  naming: false,
  propersAndRepacks: false,
}

const meta = preview.meta({
  component: InstancePage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp(),
  args: {
    name: RADARR_MAIN.name,
    data: ready({
      instance: RADARR_MAIN,
      version: "6.0.4",
      summary: SUMMARY,
    }),
    syncing: false,
    onSync: fn(),
  },
})

/** A YAML instance that syncs: its status leads to the last sync, and each row to its settings. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: /^Status/ })
    ).toHaveAttribute(
      "href",
      `/syncs/${LAST_JOB_ID}?instance=${RADARR_MAIN.name}`
    )
    await expect(
      canvas.getByRole("link", { name: /Quality Profiles 4 profiles/ })
    ).toHaveAttribute("href", "/instances/radarr-main/quality-profiles")
  },
})

/** A new instance from the web UI: no sync yet, and nothing set. */
export const NeverSynced = meta.story({
  args: {
    name: RADARR_4K.name,
    data: ready({
      instance: { ...RADARR_4K, lastSync: null },
      version: "6.0.4",
      summary: UNSET,
    }),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Never synced")).toBeVisible()
    await expect(canvas.queryByRole("link", { name: /^Status/ })).toBeNull()
  },
})

export const Syncing = meta.story({
  args: { syncing: true },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Syncing" })
    ).toBeDisabled()
  },
})

/** Radarr did not answer, so its version is unknown. The instance is also turned off. */
export const LastSyncFailed = meta.story({
  args: {
    name: RADARR_4K.name,
    data: ready({ instance: RADARR_4K_DISABLED, summary: UNSET }),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Error")).toBeVisible()
    await expect(canvas.getByText("Disabled")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Sync now" })).toBeEnabled()
  },
})

/** A YAML edit with errors: they show above the configuration that syncs still use. */
export const ChangeRejected = meta.story({
  args: {
    name: SONARR_MAIN.name,
    data: ready({
      instance: SONARR_MAIN_REJECTED,
      version: "4.0.10",
      summary: { ...SUMMARY, qualitySizes: "series" },
    }),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Syncing the last working configuration until fixed."
    )
    await expect(
      canvas.getByRole("link", { name: /Quality Profiles 4 profiles/ })
    ).toBeVisible()
  },
})

/** Errors and no earlier configuration that worked: only the connection settings can show. */
export const LeftOut = meta.story({
  args: { data: ready({ instance: RADARR_MAIN_RENAMED }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Not syncing until fixed."
    )
    await expect(
      canvas.getByRole("button", { name: "Sync now" })
    ).toBeDisabled()
    await expect(
      canvas.getByRole("list", { name: "Configuration" }).querySelectorAll("li")
    ).toHaveLength(1)
  },
})

export const Loading = meta.story({
  args: { data: { state: "loading" } },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[aria-busy=true]")).not.toBeNull()
    )
  },
})

export const LoadFailed = meta.story({
  args: {
    data: {
      state: "failed",
      reason:
        "Cannot reach the Recyclarr server. Check that it runs, then try again.",
      onRetry: fn(),
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Cannot load radarr-main"
    )
  },
})
