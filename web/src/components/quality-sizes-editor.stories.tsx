import { useState } from "react"
import { expect, screen, userEvent, waitFor, within } from "storybook/test"

import { NO_SIZES, sizeProblems, type SizesConfig } from "@/lib/quality-sizes"
import { RADARR_LIMIT, RADARR_SIZES } from "@/lib/sample-sizes"

import preview from "../../.storybook/preview"
import { QualitySizesEditor } from "./quality-sizes-editor"
import { TooltipProvider } from "./ui/tooltip"

const MOVIE: SizesConfig = { ...NO_SIZES, type: "movie" }

const meta = preview.meta({
  component: QualitySizesEditor,
  args: {
    types: RADARR_SIZES,
    value: MOVIE,
    preferredLimit: RADARR_LIMIT,
    optional: true,
    errorOf: () => undefined,
    onChange: () => {},
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  // The page owns the value and checks it; here every change is checked
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    const problems = sizeProblems(args.types, value, args.preferredLimit)
    return (
      <QualitySizesEditor
        {...args}
        value={value}
        errorOf={(field) => problems.find((p) => p.field === field)?.message}
        onChange={args.onChange && setValue}
      />
    )
  },
})

type Canvas = ReturnType<typeof within>

const size = (canvas: Canvas, name: string) =>
  canvas.getByRole("textbox", { name })

/** Replaces a size and leaves the field, as a user does. */
async function enter(field: HTMLElement, text: string) {
  await userEvent.clear(field)
  if (text) await userEvent.type(field, text)
  await userEvent.tab()
}

/** The guide's sizes. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(size(canvas, "Bluray-1080p Min")).toHaveValue("50.8")
  },
})

/** The dropdown previews each type; picking one shows its sizes. */
export const TypePicked = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Type" }))
    const streaming = await screen.findByRole("option", {
      name: /sqp-streaming/,
    })
    await expect(streaming).toHaveTextContent("WEBDL-1080p: 12.5 to 102")
    await userEvent.click(streaming)
    await waitFor(() =>
      expect(size(canvas, "Bluray-1080p Max")).toHaveValue("154")
    )
  },
})

/** A changed size has a border, shows the guide's size, and offers a reset. */
export const Changed = meta.story({
  args: { value: { ...MOVIE, changes: { "WEBDL-1080p": { min: "20" } } } },
  play: async ({ canvas }) => {
    await expect(size(canvas, "WEBDL-1080p Min")).toHaveValue("20")
    await expect(canvas.getByText("Default: 12.5")).toBeVisible()
    await expect(
      canvas.getByRole("button", { name: "Reset WEBDL-1080p to default" })
    ).toBeVisible()
  },
})

/** Typing the guide's own value is no change; an empty maximum is unlimited. */
export const SizesTyped = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    const min = size(canvas, "WEBDL-1080p Min")
    const reset = () =>
      canvas.queryByRole("button", { name: "Reset WEBDL-1080p to default" })
    await enter(min, "20")
    await expect(reset()).toBeVisible()
    await enter(min, "12.5")
    await expect(reset()).toBeNull()
    const max = size(canvas, "Bluray-1080p Max")
    await enter(max, "")
    await expect(max).toHaveValue("Unlimited")
  },
})

/** A ratio places every preferred size, so those can no longer be typed. */
export const PreferredRatio = meta.story({
  args: { value: { ...MOVIE, ratio: "0.5" } },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("textbox", { name: "Bluray-1080p Preferred" })
    ).toBeNull()
    // Halfway from 50.8 to the largest preferred size, 1999
    await expect(canvas.getByText("1024.9")).toBeVisible()
  },
})

/** Each error shows under its quality and describes the field to change. */
export const Invalid = meta.story({
  args: {
    value: {
      type: "movie",
      ratio: "2",
      changes: {
        "HDTV-720p": { min: "." },
        "WEBDL-720p": { min: "300", preferred: "200" },
        "Bluray-1080p": { max: "1500" },
      },
    },
  },
  play: async ({ canvas }) => {
    const described = (name: string | RegExp, text: string) =>
      expect(canvas.getByRole("textbox", { name })).toHaveAccessibleDescription(
        text
      )
    await described(/^Preferred ratio/, "Enter a number from 0 to 1")
    await described("HDTV-720p Min", "Enter a number")
    await described(
      "WEBDL-720p Min",
      "Lower the minimum to the preferred size or less"
    )
    await described(
      "Bluray-1080p Preferred",
      "Lower the preferred size to the maximum or less"
    )
  },
})

/** Recyclarr leaves the sizes alone. */
export const NotManaged = meta.story({
  args: { value: NO_SIZES },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("combobox", { name: "Type" })
    ).toHaveTextContent("Not managed")
    await expect(canvas.queryByRole("textbox")).toBeNull()
  },
})

/** For a YAML instance: a table. */
export const ReadOnly = meta.story({
  args: { onChange: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("textbox")).toBeNull()
    await expect(
      canvas.getByRole("cell", { name: "Bluray-1080p" })
    ).toBeVisible()
  },
})
