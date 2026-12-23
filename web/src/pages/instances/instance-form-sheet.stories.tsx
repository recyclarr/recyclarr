import { http, HttpResponse, type HttpHandler } from "msw"
import { expect, fn, mocked, userEvent, waitFor, within } from "storybook/test"

import type {
  CreateInstanceRequest,
  InstanceResponse,
  TestInstanceRequest,
  TestSavedInstanceRequest,
} from "@/api/generated/recyclarr"
import { Toaster } from "@/components/ui/sonner"
import {
  BASE_URL_CLASH,
  RADARR_4K,
  RADARR_4K_DISABLED,
  RADARR_4K_INVALID,
  RADARR_MAIN_RENAMED,
  RENAMED_GUIDE,
  SAMPLE_INSTANCES,
  SONARR_ANIME_INVALID,
  SONARR_MAIN,
  SONARR_MAIN_REJECTED,
} from "@/lib/sample-instances"
import {
  answering,
  INSTANCES,
  never,
  problem,
  TEST_SAVED,
  TEST_UNSAVED,
} from "@/lib/story-api"
import { body, shown, type PlayContext } from "@/lib/story-queries"

import preview from "../../../.storybook/preview"
import { InstanceFormSheet } from "./instance-form-sheet"
import {
  connectionResult,
  fillNewInstance,
  writeRejected,
  type Queries,
} from "./story-fixtures"

/** A server that accepts every new instance and answers connection tests for the samples. */
const server: HttpHandler[] = [
  http.post(INSTANCES, async ({ request }) => {
    const { name, service, baseUrl, enabled } =
      (await request.json()) as CreateInstanceRequest &
        Pick<InstanceResponse, "service">
    const created: InstanceResponse = {
      name,
      service,
      baseUrl,
      enabled: enabled ?? true,
      source: "api",
      status: "valid",
      errors: [],
    }
    return HttpResponse.json(created, {
      status: 201,
      headers: { Location: `${INSTANCES}/${name}` },
    })
  }),
  http.post(TEST_UNSAVED, async ({ request }) => {
    const sent = (await request.json()) as TestInstanceRequest
    return connectionResult(sent.service ?? "sonarr", sent.baseUrl)
  }),
  http.post(TEST_SAVED, async ({ params, request }) => {
    const instance =
      SAMPLE_INSTANCES.find((i) => i.name === params.name) ?? RADARR_4K
    const sent = (await request.json()) as TestSavedInstanceRequest
    return connectionResult(instance.service, sent.baseUrl ?? instance.baseUrl)
  }),
]

const meta = preview.meta({
  component: InstanceFormSheet,
  parameters: {
    docs: {
      // The panel covers the page, so each story gets its own frame
      story: { inline: false, height: "720px" },
    },
  },
  beforeEach: answering(...server),
  args: {
    target: { mode: "add" },
    open: true,
    onOpenChange: fn(),
    takenNames: SAMPLE_INSTANCES.map((i) => i.name),
    onSaved: fn(),
  },
  // Toasts report a successful connection test
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
})

const editing = (instance: InstanceResponse) => ({
  target: { mode: "edit", instance } as const,
  takenNames: SAMPLE_INSTANCES.map((i) => i.name).filter(
    (n) => n !== instance.name
  ),
})

const viewing = (instance: InstanceResponse) => ({
  target: { mode: "view", instance } as const,
})

/** The open panel. It renders outside the story root. */
async function panelOf({ canvasElement }: PlayContext) {
  return within(await shown(body(canvasElement).findByRole("dialog")))
}

async function save(panel: Queries) {
  await userEvent.click(panel.getByRole("button", { name: "Save" }))
}

async function testConnection(panel: Queries) {
  await userEvent.click(panel.getByRole("button", { name: "Test connection" }))
}

async function fillNew(context: PlayContext) {
  const panel = await panelOf(context)
  await fillNewInstance(panel, body(context.canvasElement))
  return panel
}

/** Waits for a pop-up message with this text. */
async function expectToast({ canvasElement }: PlayContext, text: string) {
  await shown(body(canvasElement).findByText(text))
}

// Add

/** Expects the open panel to have no line under its title, which would only restate it. */
const expectNoDescription = ({ canvasElement }: PlayContext) =>
  expect(
    body(canvasElement).getByRole("dialog")
  ).not.toHaveAccessibleDescription()

/** The empty add form under its title alone; a new instance starts enabled. */
export const Default = meta.story({
  play: async (context) => {
    const panel = await panelOf(context)
    await expectNoDescription(context)
    await expect(panel.getByLabelText("Name")).toHaveValue("")
    await expect(panel.queryByText("Leave blank")).toBeNull()
    await expect(panel.getByRole("checkbox", { name: "Enabled" })).toBeChecked()
  },
})

/** Clearing Enabled before saving adds the instance turned off. */
export const AddDisabled = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const panel = await fillNew(context)
    await userEvent.click(panel.getByRole("checkbox", { name: "Enabled" }))
    await save(panel)
    await waitFor(() => expect(context.args.onSaved).toHaveBeenCalled())
    const [saved] = mocked(context.args.onSaved).mock.calls[0]
    await expect(saved).toMatchObject({ name: "sonarr-anime", enabled: false })
  },
})

/** Saving an empty form names each missing field under it. */
export const AddInvalid = meta.story({
  play: async (context) => {
    const panel = await panelOf(context)
    await save(panel)
    await expect(panel.getByLabelText("Name")).toHaveAccessibleDescription(
      "Enter a name"
    )
    await expect(panel.getByLabelText("API key")).toHaveAccessibleDescription(
      "Enter the API key"
    )
  },
})

/** A name another instance has, ignoring case, is refused before saving. */
export const AddDuplicateName = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const panel = await panelOf(context)
    await userEvent.type(panel.getByLabelText("Name"), "Radarr-Main")
    await save(panel)
    await expect(panel.getByLabelText("Name")).toHaveAccessibleDescription(
      "An instance named Radarr-Main already exists"
    )
  },
})

/** While the server saves, Save is disabled and shows a spinner. */
export const AddSaving = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(INSTANCES, never)),
  play: async (context) => {
    const panel = await fillNew(context)
    await save(panel)
    await expect(panel.getByRole("button", { name: "Saving" })).toBeDisabled()
  },
})

/** A successful save hands the saved instance to the page, which closes the panel. */
export const AddSaved = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const panel = await fillNew(context)
    await save(panel)
    await waitFor(() => expect(context.args.onSaved).toHaveBeenCalled())
    const [saved] = mocked(context.args.onSaved).mock.calls[0]
    await expect(saved).toMatchObject({ name: "sonarr-anime", source: "api" })
  },
})

/** The server finds a base URL clash: the error shows under Base URL, not in an alert. */
export const SaveClash = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(INSTANCES, writeRejected)),
  play: async (context) => {
    const panel = await fillNew(context)
    await save(panel)
    const baseUrl = panel.getByLabelText("Base URL")
    await waitFor(() =>
      expect(baseUrl).toHaveAccessibleDescription(
        "Shares its base URL with sonarr-main"
      )
    )
    await expect(baseUrl).toHaveAttribute("aria-invalid", "true")
    await expect(panel.queryByRole("alert")).toBeNull()
  },
})

/** The save cannot reach the server: the panel stays open with the reason in an alert. */
export const SaveFailed = meta.story({
  beforeEach: answering(http.post(INSTANCES, () => HttpResponse.error())),
  play: async (context) => {
    const panel = await fillNew(context)
    await save(panel)
    await expect(await panel.findByRole("alert")).toHaveTextContent(
      "Cannot reach the Recyclarr server"
    )
    await expect(panel.getByLabelText("Name")).toHaveValue("sonarr-anime")
  },
})

// Edit

/**
 * The edit form, under its title alone, starts with the saved settings and an empty key that
 * keeps the stored one.
 */
export const Edit = meta.story({
  args: editing(RADARR_4K),
  play: async (context) => {
    const panel = await panelOf(context)
    await expectNoDescription(context)
    await expect(panel.getByLabelText("Base URL")).toHaveValue(
      "http://radarr-4k:7878"
    )
    await expect(panel.getByLabelText("API key")).toHaveValue("")
    await expect(panel.getByLabelText("Service")).toBeDisabled()
    await expect(panel.getByRole("checkbox", { name: "Enabled" })).toBeChecked()
  },
})

/** A disabled API instance opens with Enabled cleared. */
export const EditDisabled = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K_DISABLED),
  play: async (context) => {
    const panel = await panelOf(context)
    await expect(
      panel.getByRole("checkbox", { name: "Enabled" })
    ).not.toBeChecked()
  },
})

/** The eye button shows the typed key. */
export const ApiKeyShown = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K),
  play: async (context) => {
    const panel = await panelOf(context)
    const key = panel.getByLabelText("API key")
    await userEvent.type(key, "a1b2c3d4e5f6")
    await userEvent.click(panel.getByRole("button", { name: "Show API key" }))
    await expect(key).toHaveAttribute("type", "text")
  },
})

/** An API instance that fails a check: the error shows under the field it is about. */
export const InvalidApi = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K_INVALID),
  play: async (context) => {
    const baseUrl = (await panelOf(context)).getByLabelText("Base URL")
    await expect(baseUrl).toHaveAccessibleDescription(BASE_URL_CLASH.detail)
    await expect(baseUrl).toHaveAttribute("aria-invalid", "true")
  },
})

/** Cancel asks the page to close the panel. */
export const Canceled = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K),
  play: async (context) => {
    const panel = await panelOf(context)
    await userEvent.click(panel.getByRole("button", { name: "Cancel" }))
    await expect(context.args.onOpenChange).toHaveBeenCalledWith(false)
  },
})

// View

/**
 * A YAML instance opens as plain-text rows, starting with its file. It has no connection test:
 * its last sync shows whether the connection works.
 */
export const View = meta.story({
  args: viewing(SONARR_MAIN),
  play: async (context) => {
    const panel = await panelOf(context)
    await expect(panel.getByText("recyclarr.yml")).toBeVisible()
    await expect(panel.getByText("http://sonarr:8989")).toBeVisible()
    await expect(panel.getByText("Enabled").closest("div")).toHaveTextContent(
      "Yes"
    )
    await expect(panel.queryByRole("textbox")).toBeNull()
    await expect(panel.queryByRole("button", { name: "Save" })).toBeNull()
    await expect(
      panel.queryByRole("button", { name: "Test connection" })
    ).toBeNull()
  },
})

/** A YAML instance that never passed its checks lists its errors above the settings. */
export const InvalidYaml = meta.story({
  args: viewing(SONARR_ANIME_INVALID),
  play: async (context) => {
    const panel = await panelOf(context)
    await expect(panel.getByText("Not syncing until fixed.")).toBeVisible()
    await expect(panel.getByText("api_key must be set")).toBeVisible()
    await expect(panel.getByText("Not set in the file")).toBeVisible()
  },
})

/**
 * A YAML instance whose included file uses a renamed setting: the error names the upgrade guide
 * by its title, never by its address.
 */
export const InvalidYamlWithDocs = meta.story({
  tags: ["behavior"],
  args: viewing(RADARR_MAIN_RENAMED),
  play: async (context) => {
    const panel = await panelOf(context)
    await expect(
      panel.getByRole("link", { name: RENAMED_GUIDE.title })
    ).toHaveAttribute("href", RENAMED_GUIDE.url)
    await expect(panel.queryByText(/https:/)).toBeNull()
  },
})

/** A YAML edit that failed its checks: syncs keep the last settings that passed. */
export const ChangeRejected = meta.story({
  tags: ["behavior"],
  args: viewing(SONARR_MAIN_REJECTED),
  play: async (context) => {
    const panel = await panelOf(context)
    await expect(
      panel.getByText("Syncing the last working configuration until fixed.")
    ).toBeVisible()
    await expect(panel.getByText(BASE_URL_CLASH.detail)).toBeVisible()
  },
})

// Test connection

/** Testing checks only the connection fields. */
export const TestInvalidFields = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const panel = await panelOf(context)
    await userEvent.type(panel.getByLabelText("Base URL"), "sonarr:8989")
    await testConnection(panel)
    await expect(panel.getByLabelText("Base URL")).toHaveAccessibleDescription(
      "Start the URL with http:// or https://"
    )
    await expect(panel.getByLabelText("Name")).not.toHaveAttribute(
      "aria-invalid"
    )
  },
})

/** While the test runs, its button is disabled and shows a spinner. */
export const TestRunning = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K),
  beforeEach: answering(http.post(TEST_SAVED, never)),
  play: async (context) => {
    const panel = await panelOf(context)
    await testConnection(panel)
    await expect(
      panel.getByRole("button", { name: "Testing connection" })
    ).toBeDisabled()
  },
})

/**
 * A changed base URL with the key left blank tests with the stored key; success is a pop-up with
 * the version.
 */
export const TestSucceeded = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K),
  play: async (context) => {
    const panel = await panelOf(context)
    const baseUrl = panel.getByLabelText("Base URL")
    await userEvent.clear(baseUrl)
    await userEvent.type(baseUrl, "http://radarr-uhd:7878")
    await testConnection(panel)
    await expectToast(context, "radarr-4k: connected to Radarr v5.14.0")
  },
})

/** A new instance tests with the typed settings before it is saved. */
export const TestUnsavedSucceeded = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const panel = await fillNew(context)
    await testConnection(panel)
    await expectToast(context, "sonarr-anime: connected to Sonarr v4.0.10")
  },
})

/** The service cannot be reached: an alert in the panel says what to check. */
export const TestFailed = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K),
  play: async (context) => {
    const panel = await panelOf(context)
    await testConnection(panel)
    await expect(await panel.findByRole("alert")).toHaveTextContent(
      "Cannot connect to radarr-4k"
    )
  },
})

/** The service refuses the key. */
export const TestKeyRejected = meta.story({
  tags: ["behavior"],
  args: editing(RADARR_4K),
  beforeEach: answering(
    http.post(TEST_SAVED, () =>
      problem(502, { failure: "serviceUnauthenticated" })
    )
  ),
  play: async (context) => {
    const panel = await panelOf(context)
    await testConnection(panel)
    await expect(await panel.findByRole("alert")).toHaveTextContent(
      "The server rejected the API key."
    )
  },
})
