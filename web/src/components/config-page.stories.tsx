import { expect, fn, waitFor } from "storybook/test"

import { fromYaml, SONARR_V4 } from "@/lib/sample-config"
import { ready } from "@/lib/story-config"
import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { ConfigPage } from "./config-page"

const meta = preview.meta({
  component: ConfigPage<string>,
  decorators: [withStoryRouter],
  args: {
    title: "Quality Sizes",
    instance: SONARR_V4,
    data: ready("The page's settings."),
    children: (value: string) => <p>{value}</p>,
  },
})

/** The header names the instance and its version. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("sonarr-main")).toBeVisible()
    await expect(canvas.getByText("Sonarr v4.0.10")).toBeVisible()
    await expect(canvas.getByText("The page's settings.")).toBeVisible()
  },
})

/** The YAML tag and the file name say why nothing can be edited here. */
export const Yaml = meta.story({
  args: { instance: fromYaml(SONARR_V4) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("YAML")).toBeVisible()
    await expect(canvas.getByText("recyclarr.yml")).toBeVisible()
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
      "Cannot load Quality Sizes"
    )
    await expect(
      canvas.getByRole("button", { name: "Try again" })
    ).toBeEnabled()
  },
})
