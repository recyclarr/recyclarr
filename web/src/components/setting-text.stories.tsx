import preview from "../../.storybook/preview"
import { SettingText } from "./setting-text"

const meta = preview.meta({
  component: SettingText,
  args: { label: "Base URL", value: "http://radarr:7878" },
})

export const Default = meta.story({})

/** A setting that neither the guide nor the user sets. */
export const NotManaged = meta.story({
  args: { label: "Propers and repacks", value: "Not managed" },
})

/** Syncs skip the value, such as a name that the guide does not have. */
export const Skipped = meta.story({
  args: {
    label: "Sizes",
    value: "movies",
    skipReason: "qualitySizeDefinitionReferenceMismatch",
  },
})
