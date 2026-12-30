import { http, HttpResponse } from "msw"
import { expect, fn, mocked, userEvent, within } from "storybook/test"

import type { InstanceResponse } from "@/api/generated/recyclarr"
import {
  BASE_URL_CLASH,
  RADARR_4K,
  RADARR_4K_INVALID,
  RADARR_MAIN_RENAMED,
  RENAMED_GUIDE,
  SONARR_ANIME_INVALID,
  SONARR_MAIN,
} from "@/lib/sample-instances"
import { answering, INSTANCE, never, TEST_SAVED } from "@/lib/story-api"
import { inApp, PAGE_PARAMETERS, ready } from "@/lib/story-config"
import { body, fill, shown, type PlayContext } from "@/lib/story-queries"

import preview from "../../../.storybook/preview"
import { InstanceGeneralPage } from "./instance-general-page"
import { server } from "./story-server"

const showing = (instance: InstanceResponse, version?: string) => ({
  name: instance.name,
  data: ready({ instance, version }),
})

const meta = preview.meta({
  component: InstanceGeneralPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("general"),
  beforeEach: answering(...server),
  args: {
    ...showing(RADARR_4K, "6.0.4"),
    takenNames: ["radarr-main", "sonarr-main"],
    onSaved: fn(),
  },
})

/** Changes the base URL and clicks Save. */
async function saveChange({ canvasElement }: PlayContext) {
  const page = within(canvasElement)
  await fill(await page.findByLabelText("Base URL"), "http://radarr-uhd:7878")
  await userEvent.click(page.getByRole("button", { name: "Save" }))
  return page
}

async function testConnection({ canvasElement }: PlayContext) {
  const page = within(canvasElement)
  await userEvent.click(
    await page.findByRole("button", { name: "Test connection" })
  )
  return page
}

/** An API instance: its service cannot change, and an empty key keeps the stored one. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Name")).toHaveValue("radarr-4k")
    await expect(canvas.getByLabelText("API key")).toHaveValue("")
    await expect(canvas.getByLabelText("Service")).toHaveAttribute(
      "aria-readonly",
      "true"
    )
    await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled()
  },
})

/** A YAML instance: the same form locked, without buttons or API key. */
export const Yaml = meta.story({
  args: showing(SONARR_MAIN, "4.0.10"),
  play: async ({ canvas }) => {
    const url = await canvas.findByLabelText("Base URL")
    await expect(url).toHaveValue("http://sonarr:8989")
    await expect(url).toHaveAttribute("readonly")
    await expect(canvas.getByRole("note")).toHaveTextContent(
      "Edit recyclarr.yml on the server to change this page."
    )
    for (const name of ["Save", "Test connection"]) {
      await expect(canvas.queryByRole("button", { name })).toBeNull()
    }
  },
})

/** A YAML instance that never passed its checks lists its errors above the settings. */
export const YamlInvalid = meta.story({
  args: showing(SONARR_ANIME_INVALID),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Not syncing until fixed."
    )
    await expect(
      canvas.getByPlaceholderText("Not set in the file")
    ).toBeVisible()
  },
})

/**
 * A YAML instance whose included file uses a renamed setting: the error names the upgrade guide
 * by its title, never by its address.
 */
export const YamlInvalidWithDocs = meta.story({
  tags: ["behavior"],
  args: showing(RADARR_MAIN_RENAMED),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: RENAMED_GUIDE.title })
    ).toHaveAttribute("href", RENAMED_GUIDE.url)
    await expect(canvas.queryByText(/https:/)).toBeNull()
  },
})

/** The eye button shows the typed key. */
export const ApiKeyShown = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    const key = await canvas.findByLabelText("API key")
    await fill(key, "a1b2c3d4e5f6")
    await userEvent.click(canvas.getByRole("button", { name: "Show API key" }))
    await expect(key).toHaveAttribute("type", "text")
  },
})

/** An API instance that fails a check: the error shows under the field it is about. */
export const StoredError = meta.story({
  tags: ["behavior"],
  args: showing(RADARR_4K_INVALID),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByLabelText("Base URL")
    ).toHaveAccessibleDescription(BASE_URL_CLASH.detail)
  },
})

/** The save cannot reach the server: the changes stay, with the reason above them. */
export const SaveFailed = meta.story({
  beforeEach: answering(http.patch(INSTANCE, () => HttpResponse.error())),
  play: async (context) => {
    const page = await saveChange(context)
    await expect(await page.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
    await expect(page.getByLabelText("Base URL")).toHaveValue(
      "http://radarr-uhd:7878"
    )
  },
})

export const Saving = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.patch(INSTANCE, never)),
  play: async (context) => {
    const page = await saveChange(context)
    await expect(
      await page.findByRole("button", { name: "Saving" })
    ).toBeDisabled()
  },
})

/** After a save, the form starts again from the stored settings, and the typed key is gone. */
export const Saved = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const { args, canvas, canvasElement } = context
    await fill(await canvas.findByLabelText("API key"), "a1b2c3d4e5f6")
    await saveChange(context)
    await shown(body(canvasElement).findByText("radarr-4k: saved"))
    await expect(canvas.getByLabelText("API key")).toHaveValue("")
    await expect(canvas.getByLabelText("Base URL")).toHaveValue(
      "http://radarr-uhd:7878"
    )
    await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled()
    const [saved] = mocked(args.onSaved).mock.calls[0]
    await expect(saved).toMatchObject({ baseUrl: "http://radarr-uhd:7878" })
  },
})

/** A changed base URL with the key left blank tests with the stored key. */
export const TestPassed = meta.story({
  play: async (context) => {
    const page = within(context.canvasElement)
    await fill(await page.findByLabelText("Base URL"), "http://radarr-uhd:7878")
    await testConnection(context)
    await shown(
      body(context.canvasElement).findByText(
        "radarr-4k: connected to Radarr v5.14.0"
      )
    )
  },
})

/** Radarr cannot be reached. */
export const TestFailed = meta.story({
  play: async (context) => {
    const page = await testConnection(context)
    await expect(await page.findByRole("alert")).toHaveTextContent(
      "Cannot connect to radarr-4k"
    )
  },
})

export const TestRunning = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(TEST_SAVED, never)),
  play: async (context) => {
    const page = await testConnection(context)
    await expect(
      await page.findByRole("button", { name: "Testing connection" })
    ).toBeDisabled()
  },
})

/** Leaving with unsaved changes asks first. */
export const LeaveUnsaved = meta.story({
  tags: ["behavior"],
  play: async ({ canvas, canvasElement }) => {
    await fill(await canvas.findByLabelText("Name"), "radarr-uhd")
    await userEvent.click(canvas.getByRole("link", { name: "Overview" }))
    const dialog = within(
      await shown(body(canvasElement).findByRole("alertdialog"))
    )
    await expect(
      dialog.getByText("Your changes to General are not saved.")
    ).toBeVisible()
  },
})
