import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { expect, screen, userEvent, waitFor, within } from "storybook/test"

import { useConfigForm, type SaveProblem } from "@/hooks/use-config-form"
import { refuses, saves, savesForever } from "@/lib/story-config"
import { fill, shown } from "@/lib/story-queries"
import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { ConfigForm } from "./config-form"
import { Input } from "./ui/input"
import { Label } from "./ui/label"

/** A form with one setting, as a page builds it, and as many `links` as it takes to scroll. */
function Example(props: {
  onSave: (value: { name: string }) => Promise<SaveProblem[]>
  links?: number
  /** The saved value, which can change while the form is open. */
  saved?: string
}) {
  const form = useConfigForm({
    saved: { name: props.saved ?? "Kids 720p" },
    validate: ({ name }) =>
      name ? [] : [{ field: "name", message: "Enter a name" }],
    onSave: props.onSave,
  })
  const error = form.errorOf("name")
  return (
    <div className="flex flex-col gap-4">
      <Link to="/overview">Overview</Link>
      <ConfigForm title="Kids 720p" form={form}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            value={form.value.name}
            onChange={(e) => form.change({ name: e.target.value }, "name")}
            aria-invalid={error ? true : undefined}
            aria-describedby="name-error"
          />
          <p id="name-error" className="text-sm text-destructive">
            {error}
          </p>
        </div>
        {Array.from({ length: props.links ?? 0 }, (_, i) => (
          <Link key={i} to="/overview">
            Setting {i + 1}
          </Link>
        ))}
      </ConfigForm>
    </div>
  )
}

const meta = preview.meta({
  component: Example,
  decorators: [withStoryRouter],
  parameters: { docs: { story: { inline: false, height: "400px" } } },
  args: { onSave: saves },
})

const field = () => screen.findByRole("textbox", { name: "Name" })
const button = (name: string) => screen.getByRole("button", { name })

/** Save and Cancel wait for a change. */
export const Default = meta.story({
  play: async () => {
    await field()
    await expect(button("Save")).toBeDisabled()
    await expect(button("Cancel")).toBeDisabled()
  },
})

/** Cancel restores the saved value; Save keeps the new one. */
export const Edited = meta.story({
  tags: ["behavior"],
  play: async () => {
    const name = await field()
    await userEvent.type(name, " HD")
    await userEvent.click(button("Cancel"))
    await expect(name).toHaveValue("Kids 720p")
    await expect(button("Save")).toBeDisabled()
    await userEvent.type(name, " HD")
    await userEvent.click(button("Save"))
    await waitFor(() => expect(button("Save")).toBeDisabled())
    await expect(name).toHaveValue("Kids 720p HD")
  },
})

/** Shows a value that another program saves, and keeps the user's changes when there are some. */
export const SavedElsewhere = meta.story({
  tags: ["behavior"],
  render: function Render(args) {
    const [saved, setSaved] = useState("Kids 720p")
    return (
      <>
        <button type="button" onClick={() => setSaved((name) => `${name}!`)}>
          Save elsewhere
        </button>
        <Example {...args} saved={saved} />
      </>
    )
  },
  play: async () => {
    const name = await field()
    await userEvent.click(button("Save elsewhere"))
    await waitFor(() => expect(name).toHaveValue("Kids 720p!"))
    await fill(name, "Mine")
    await userEvent.click(button("Save elsewhere"))
    await expect(name).toHaveValue("Mine")
    await expect(button("Save")).toBeEnabled()
  },
})

/** On a page longer than the screen, the buttons stay in view. */
export const LongPage = meta.story({
  args: { links: 40 },
  play: async () => {
    await fill(await field(), "Kids 720p HD")
    await expect(
      button("Save").getBoundingClientRect().bottom
    ).toBeLessThanOrEqual(innerHeight)
  },
})

/** The buttons that stay in view never cover the setting in focus. */
export const LongPageFocus = meta.story({
  tags: ["behavior"],
  args: { links: 40 },
  play: async () => {
    await userEvent.type(await field(), " HD")
    const save = button("Save")
    const setting = screen.getByRole("link", { name: "Setting 30" })
    setting.focus()
    await waitFor(() =>
      expect(setting.getBoundingClientRect().bottom).toBeLessThan(
        save.getBoundingClientRect().top
      )
    )
    await expect(setting.getBoundingClientRect().top).toBeGreaterThan(0)
    await expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      innerHeight
    )
  },
})

/** Save checks the settings first and moves to the first error. */
export const Invalid = meta.story({
  play: async () => {
    const name = await field()
    await userEvent.clear(name)
    await userEvent.click(button("Save"))
    await expect(name).toHaveAccessibleDescription("Enter a name")
    await expect(name).toHaveFocus()
  },
})

/** After a refused save, every change is checked at once. */
export const InvalidRechecked = meta.story({
  tags: ["behavior"],
  play: async () => {
    const name = await field()
    await userEvent.clear(name)
    await userEvent.click(button("Save"))
    await userEvent.type(name, "K")
    await expect(name).not.toHaveAttribute("aria-invalid")
    await userEvent.clear(name)
    await expect(name).toHaveAccessibleDescription("Enter a name")
  },
})

/** A problem the server reports about one setting clears when the user changes it. */
export const Refused = meta.story({
  tags: ["behavior"],
  args: { onSave: refuses({ field: "name", message: "Already used" }) },
  play: async () => {
    const name = await field()
    await userEvent.type(name, " HD")
    await userEvent.click(button("Save"))
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Already used")
    )
    await userEvent.type(name, "R")
    await expect(name).not.toHaveAttribute("aria-invalid")
  },
})

export const Saving = meta.story({
  args: { onSave: savesForever },
  play: async () => {
    await fill(await field(), "Kids 720p HD")
    await userEvent.click(button("Save"))
    await expect(
      await screen.findByRole("button", { name: "Saving" })
    ).toBeDisabled()
  },
})

/** Leaving with unsaved changes asks first. */
export const Leaving = meta.story({
  play: async () => {
    await fill(await field(), "Kids 720p HD")
    await userEvent.click(screen.getByRole("link", { name: "Overview" }))
    await shown(screen.findByRole("alertdialog"))
  },
})

/** Cancel stays on the page and keeps the changes. */
export const LeavingCanceled = meta.story({
  tags: ["behavior"],
  play: async () => {
    const name = await field()
    await userEvent.type(name, " HD")
    await userEvent.click(screen.getByRole("link", { name: "Overview" }))
    const dialog = within(await shown(screen.findByRole("alertdialog")))
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await expect(name).toHaveValue("Kids 720p HD")
  },
})
