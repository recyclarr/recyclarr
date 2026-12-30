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
