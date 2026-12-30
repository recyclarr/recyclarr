import { http } from "msw"
import { expect, fn, mocked, userEvent, waitFor, within } from "storybook/test"

import { AppFrame } from "@/components/app-frame"
import { SAMPLE_INSTANCES } from "@/lib/sample-instances"
import { answering, INSTANCES, never } from "@/lib/story-api"
import { PAGE_PARAMETERS } from "@/lib/story-config"
import { body, fill, shown, type PlayContext } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"
import { HOME, NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
import { fillNewInstance, writeRejected } from "../instances/story-fixtures"
import { AddInstancePage } from "./add-instance-page"
import { server } from "./story-server"

const meta = preview.meta({
  component: AddInstancePage,
  parameters: PAGE_PARAMETERS,
  decorators: [
    (Story) => (
      <AppFrame
        nav={NAV}
        home={HOME}
        currentHref="/instances"
        back={{ title: "Instances", href: "/instances", onBack: fn() }}
      >
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
  beforeEach: answering(...server),
  args: {
    takenNames: SAMPLE_INSTANCES.map((i) => i.name),
    onSaved: fn(),
  },
})

async function fillNew({ canvasElement }: PlayContext) {
  const page = within(canvasElement)
  await page.findByLabelText("Name")
  await fillNewInstance(page, body(canvasElement))
  return page
}

/** The empty form; a new instance starts enabled. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Name")).toHaveValue("")
    await expect(
      canvas.getByRole("checkbox", { name: "Enabled" })
    ).toBeChecked()
    await expect(canvas.queryByText(/Leave blank/)).toBeNull()
  },
})

/** Saving a form with missing and wrong values names each one under its field. */
export const InvalidFields = meta.story({
  play: async ({ canvas }) => {
    const name = await canvas.findByLabelText("Name")
    await fill(name, "Radarr-Main")
    await fill(canvas.getByLabelText("Base URL"), "radarr:7878")
    await userEvent.click(canvas.getByRole("button", { name: "Save" }))
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription(
        "An instance named Radarr-Main already exists"
      )
    )
    await expect(canvas.getByLabelText("API key")).toHaveAccessibleDescription(
      "Enter the API key"
    )
  },
})

/** The page that shows the form gets the instance as the server stored it. */
export const Saved = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const page = await fillNew(context)
    await userEvent.click(page.getByRole("checkbox", { name: "Enabled" }))
    await userEvent.click(page.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(context.args.onSaved).toHaveBeenCalled())
    const [saved] = mocked(context.args.onSaved).mock.calls[0]
    await expect(saved).toMatchObject({ name: "sonarr-anime", enabled: false })
  },
})

/** The server finds a base URL clash: the error shows under Base URL, not in an alert. */
export const SaveClash = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(INSTANCES, writeRejected)),
  play: async (context) => {
    const page = await fillNew(context)
    await userEvent.click(page.getByRole("button", { name: "Save" }))
    await waitFor(() =>
      expect(page.getByLabelText("Base URL")).toHaveAccessibleDescription(
        "Shares its base URL with sonarr-main"
      )
    )
    await expect(page.queryByRole("alert")).toBeNull()
  },
})

export const Saving = meta.story({
  tags: ["behavior"],
  beforeEach: answering(http.post(INSTANCES, never)),
  play: async (context) => {
    const page = await fillNew(context)
    await userEvent.click(page.getByRole("button", { name: "Save" }))
    await expect(
      await page.findByRole("button", { name: "Saving" })
    ).toBeDisabled()
  },
})

/** A new instance tests with the typed settings before it is saved. */
export const ConnectionTested = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const page = await fillNew(context)
    await userEvent.click(page.getByRole("button", { name: "Test connection" }))
    await shown(
      body(context.canvasElement).findByText(
        "sonarr-anime: connected to Sonarr v4.0.10"
      )
    )
  },
})

/** Testing checks only the connection fields. */
export const TestInvalidFields = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    const baseUrl = await canvas.findByLabelText("Base URL")
    await fill(baseUrl, "sonarr:8989")
    await userEvent.click(
      canvas.getByRole("button", { name: "Test connection" })
    )
    await waitFor(() =>
      expect(baseUrl).toHaveAccessibleDescription(
        "Start the URL with http:// or https://"
      )
    )
    await expect(canvas.getByLabelText("Name")).not.toHaveAttribute(
      "aria-invalid"
    )
  },
})
