import preview from "../../.storybook/preview"
import { ServiceLogo } from "./service-logo"

const meta = preview.meta({
  component: ServiceLogo,
  args: { service: "sonarr" },
})

export const Sonarr = meta.story({})

export const Radarr = meta.story({ args: { service: "radarr" } })
