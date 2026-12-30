import { cn } from "cn"

import type { SupportedServices } from "@/api/generated/recyclarr"
import radarr from "@/assets/radarr.svg"
import radarrOnDark from "@/assets/radarr-on-dark.svg"
import sonarr from "@/assets/sonarr.svg"

// Radarr's mark is mostly near black, so the dark theme takes a version with a white outline
const LOGOS: Record<SupportedServices, { light: string; dark: string }> = {
  sonarr: { light: sonarr, dark: sonarr },
  radarr: { light: radarr, dark: radarrOnDark },
}

const SIZES = { sm: "size-5", default: "size-8", lg: "size-10" }

/**
 * The Sonarr or Radarr logo before an instance's name, so users tell instances apart at a glance.
 * Screen readers skip it: the service's name is also text on the page. Use `sm` in a row with one
 * line, the default size beside a name with a line under it, and `lg` in the page header.
 */
export function ServiceLogo(props: {
  service: SupportedServices
  size?: keyof typeof SIZES
}) {
  const className = cn("shrink-0", SIZES[props.size ?? "default"])
  const { light, dark } = LOGOS[props.service]
  return (
    <>
      <img src={light} alt="" className={cn(className, "dark:hidden")} />
      <img src={dark} alt="" className={cn(className, "hidden dark:block")} />
    </>
  )
}
