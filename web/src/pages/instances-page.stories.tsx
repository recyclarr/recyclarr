import type { Meta, StoryObj } from "@storybook/react-vite"
import { userEvent, within } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { NAV } from "@/navigation"

import { createSampleBackend, type InstancesBackend } from "./instances-backend"
import { InstancesPage } from "./instances-page"

const never = () => new Promise<never>(() => {})
const writeFailed = () =>
  Promise.reject(new Error("Recyclarr could not save the change. Try again."))

/** Fails the first load and succeeds after, so "Try again" shows the cards. */
function failFirstLoad(): InstancesBackend {
  const backend = createSampleBackend()
  let attempts = 0
  return {
    ...backend,
    load: () =>
      attempts++ === 0
        ? Promise.reject(
            new Error("Recyclarr could not read the instance list.")
          )
        : backend.load(),
  }
}

const meta = {
  component: InstancesPage,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: [
          "The configured Sonarr and Radarr instances, with add, edit, and delete. Each story",
          "shows one state, using sample data that acts like a slow server.",
        ].join(" "),
      },
      // Panels and dialogs cover the page, so each story gets its own frame
      story: { inline: false, height: "720px" },
    },
  },
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} currentHref="/instances">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
  args: { backend: createSampleBackend() },
  argTypes: { backend: { control: false } },
} satisfies Meta<typeof InstancesPage>

export default meta
type Story = StoryObj<typeof meta>
type PlayContext = Parameters<NonNullable<Story["play"]>>[0]

/** Panels, dialogs, and pop-ups render outside the story root. */
function page({ canvasElement }: PlayContext) {
  return within(canvasElement.ownerDocument.body)
}

/** Opens the panel from a card: "Edit" for a UI instance, "View" for a YAML instance. */
async function openPanel(
  context: PlayContext,
  action: "Edit" | "View",
  name: string
) {
  const body = page(context)
  await userEvent.click(
    await body.findByRole("button", { name: `${action} ${name}` })
  )
  return within(await body.findByRole("dialog"))
}

const openEdit = (context: PlayContext, name: string) =>
  openPanel(context, "Edit", name)

async function openAdd(context: PlayContext) {
  const body = page(context)
  await body.findByRole("button", { name: "View sonarr-main" })
  await userEvent.click(body.getByRole("button", { name: "Add instance" }))
  return within(await body.findByRole("dialog"))
}

async function fillNewInstance(context: PlayContext) {
  const panel = await openAdd(context)
  await userEvent.type(panel.getByLabelText("Name"), "sonarr-anime")
  await userEvent.click(panel.getByLabelText("Service"))
  await userEvent.click(
    await page(context).findByRole("option", { name: "Sonarr" })
  )
  await userEvent.type(
    panel.getByLabelText("Base URL"),
    "http://sonarr-anime:8989"
  )
  await userEvent.type(panel.getByLabelText("API key"), "a1b2c3d4e5f6")
  return panel
}

async function openDelete(context: PlayContext, name: string) {
  const body = page(context)
  await userEvent.click(
    await body.findByRole("button", { name: `Delete ${name}` })
  )
  return within(await body.findByRole("alertdialog"))
}

// Page

export const Default: Story = {}

export const Loading: Story = {
  args: { backend: createSampleBackend({ load: never }) },
}

export const LoadFailed: Story = {
  args: { backend: failFirstLoad() },
}

export const Empty: Story = {
  args: { backend: createSampleBackend({}, []) },
}

// Add panel

export const AddPanel: Story = {
  play: async (context) => {
    await openAdd(context)
  },
}

export const AddInvalid: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await userEvent.click(panel.getByRole("button", { name: "Save" }))
  },
}

export const AddDuplicateName: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await userEvent.type(panel.getByLabelText("Name"), "Radarr-Main")
    await userEvent.click(panel.getByRole("button", { name: "Save" }))
  },
}

export const AddSaving: Story = {
  args: { backend: createSampleBackend({ save: never }) },
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await userEvent.click(panel.getByRole("button", { name: "Save" }))
  },
}

export const AddSaved: Story = {
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await userEvent.click(panel.getByRole("button", { name: "Save" }))
  },
}

export const SaveFailed: Story = {
  args: { backend: createSampleBackend({ save: writeFailed }) },
  play: async (context) => {
    const panel = await fillNewInstance(context)
    await userEvent.click(panel.getByRole("button", { name: "Save" }))
  },
}

// Edit panel

export const EditPanel: Story = {
  play: async (context) => {
    await openEdit(context, "radarr-4k")
  },
}

export const ApiKeyShown: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.click(panel.getByRole("button", { name: "Show API key" }))
  },
}

export const EditCanceled: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.type(panel.getByLabelText("Name"), "-old")
    await userEvent.click(panel.getByRole("button", { name: "Cancel" }))
    await openEdit(context, "radarr-4k")
  },
}

export const EditSaved: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    const name = panel.getByLabelText("Name")
    await userEvent.clear(name)
    await userEvent.type(name, "radarr-uhd")
    await userEvent.click(panel.getByRole("button", { name: "Save" }))
  },
}

// YAML instances

export const YamlView: Story = {
  play: async (context) => {
    await openPanel(context, "View", "sonarr-main")
  },
}

export const YamlDeleteDisabled: Story = {
  play: async (context) => {
    const body = page(context)
    await userEvent.hover(
      await body.findByRole("button", { name: "Delete sonarr-main" })
    )
  },
}

// Test connection

export const TestInvalidFields: Story = {
  play: async (context) => {
    const panel = await openAdd(context)
    await userEvent.type(panel.getByLabelText("Base URL"), "sonarr:8989")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
  },
}

export const TestRunning: Story = {
  args: { backend: createSampleBackend({ testConnection: never }) },
  play: async (context) => {
    const panel = await openPanel(context, "View", "sonarr-main")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
  },
}

export const TestSucceeded: Story = {
  play: async (context) => {
    const panel = await openPanel(context, "View", "sonarr-main")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
  },
}

export const TestFailed: Story = {
  play: async (context) => {
    const panel = await openEdit(context, "radarr-4k")
    await userEvent.click(
      panel.getByRole("button", { name: "Test connection" })
    )
  },
}

export const TestKeyRejected: Story = {
  args: {
    backend: createSampleBackend({
      testConnection: () =>
        Promise.reject(new Error("The server rejected the API key.")),
    }),
  },
  play: TestFailed.play,
}

// Delete

export const DeleteConfirm: Story = {
  play: async (context) => {
    await openDelete(context, "radarr-4k")
  },
}

export const DeleteCanceled: Story = {
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }))
  },
}

export const Deleting: Story = {
  args: { backend: createSampleBackend({ remove: never }) },
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
  },
}

export const Deleted: Story = {
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
  },
}

export const DeleteFailed: Story = {
  args: { backend: createSampleBackend({ remove: writeFailed }) },
  play: async (context) => {
    const dialog = await openDelete(context, "radarr-4k")
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }))
  },
}
