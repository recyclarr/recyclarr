import { expect } from "storybook/test"

import preview from "../../.storybook/preview"
import { ReadOnlyField } from "./read-only-field"

const meta = preview.meta({
  component: ReadOnlyField,
  decorators: [
    (Story) => (
      <div className="max-w-form">
        <Story />
      </div>
    ),
  ],
  args: { label: "Propers and repacks", value: "Do not prefer" },
})

export const Default = meta.story({})

/** A name from the guide, joined with the text it stands for. */
export const WithPattern = meta.story({
  args: {
    label: "Movie folder format",
    value: "plex-imdb",
    pattern: "{Movie CleanTitle} ({Release Year}) {imdb-{ImdbId}}",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("textbox", { name: "Movie folder format" })
    ).toHaveAccessibleDescription(
      "{Movie CleanTitle} ({Release Year}) {imdb-{ImdbId}}"
    )
  },
})

export const WithHint = meta.story({
  args: { label: "Sizes", value: "movie", hint: "Set by this profile." },
})

/** Syncs skip the value, such as a name that the guide does not have. */
export const Skipped = meta.story({
  args: {
    label: "Sizes",
    value: "movies",
    skipReason: "qualitySizeDefinitionReferenceMismatch",
  },
})
