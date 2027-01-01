// What the story files of the profile page share: one file for each kind of profile, one for the
// states any profile can have, and one for the hidden behavior tests

import { useState, type ComponentProps } from "react"
import { fn, screen, userEvent } from "storybook/test"

import type { ConfigData } from "@/components/config-page"
import { RADARR } from "@/lib/sample-config"
import { inApp, PAGE_PARAMETERS, ready, saves } from "@/lib/story-config"
import { profileHref } from "@/navigation"

import {
  profileName,
  type ProfileConfig,
  type ProfileView,
} from "../profile-model"
import { ProfilePage } from "../profile-page"
import { HD_VIEW } from "../sample-profiles"

/** The meta of every story file of the page: a guide profile on Radarr. */
export const PROFILE_PAGE = {
  parameters: PAGE_PARAMETERS,
  decorators: inApp("quality-profiles", {
    path: "hd",
    backTo: "Quality Profiles",
  }),
  args: {
    instance: RADARR,
    data: ready(HD_VIEW),
    part: "general" as const,
    onPartChange: fn(),
    onSave: saves,
    onDelete: fn(async () => {}),
    onDeleted: fn(),
  },
  // The app keeps the open part in the address; here it is state
  render: function Render(args: ComponentProps<typeof ProfilePage>) {
    const [part, setPart] = useState(args.part)
    return (
      <ProfilePage
        profiles={profilesWith(args.data)}
        {...args}
        part={part}
        onPartChange={setPart}
      />
    )
  },
}

/** The saved profile that `data` holds and the others of its instance; none for a new profile. */
function profilesWith(data: ConfigData<ProfileView>) {
  const name = data.state === "ready" && profileName(data.value)
  if (!name) return undefined
  return [name, ...data.value.takenNames].map((n) => ({
    name: n,
    href: profileHref(RADARR.name, n),
  }))
}

/** `view` with some of its saved settings replaced. */
export const changed = (view: ProfileView, config: Partial<ProfileConfig>) =>
  ready({ ...view, config: { ...view.config, ...config } })

export const button = (name: string | RegExp) =>
  screen.findByRole("button", { name })
export const field = (name: string) => screen.findByRole("textbox", { name })
export const select = (name: string) => screen.findByRole("combobox", { name })
export const checkbox = (name: string) =>
  screen.findByRole("checkbox", { name })
export const save = async () => userEvent.click(await button("Save"))
