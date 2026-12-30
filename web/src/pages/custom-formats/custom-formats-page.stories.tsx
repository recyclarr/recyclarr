import { expect, fn, userEvent, waitFor, within } from "storybook/test"

import type { GuideGroup, ProfileRef } from "@/lib/guide-config"
import {
  ANIME,
  AUDIO,
  fromYaml,
  GUIDE_FORMATS,
  HD,
  OWN,
  PROFILE_SCORES,
  PROFILES,
  RADARR,
  readOnly,
  STREAMING,
  UHD,
  UNWANTED,
} from "@/lib/sample-config"
import {
  inApp,
  PAGE_PARAMETERS,
  ready,
  refuses,
  saves,
} from "@/lib/story-config"
import { body, fill, shown, type PlayContext } from "@/lib/story-queries"

import preview from "../../../.storybook/preview"
import { CustomFormatsPage } from "./custom-formats-page"
import {
  formatField,
  type CustomFormatsView,
  type Source,
  type UsedFormat,
} from "./custom-formats-model"

/** What each profile of the instance uses, turned into the list of who uses each custom format. */
function usedFormats() {
  const used = new Map<string, UsedFormat>()
  const add = (id: string, name: string, by: ProfileRef, source: Source) => {
    const format = used.get(id) ?? { id, name, usedBy: [] }
    used.set(id, format)
    const use = format.usedBy.find((u) => u.profile === by.name)
    if (use) use.sources.push(source)
    else {
      format.usedBy.push({
        profile: by.name,
        href: `/instances/radarr-4k/quality-profiles/${by.id}?part=formats`,
        sources: [source],
      })
    }
  }
  const groups: [GuideGroup, ProfileRef[]][] = [
    [UNWANTED, [HD, UHD, OWN]],
    [STREAMING, [HD, UHD]],
    [AUDIO, [UHD]],
  ]
  for (const [{ name, members }, profiles] of groups) {
    for (const m of members.filter((all) => all.onByDefault)) {
      profiles.forEach((p) => add(m.id, m.name, p, { kind: "group", name }))
    }
  }
  for (const profile of [HD, UHD, ANIME]) {
    for (const name of Object.keys(PROFILE_SCORES[profile.id])) {
      add(name, name, profile, { kind: "guideProfile" })
    }
  }
  for (const profile of PROFILES) {
    add("freeleech", "FreeLeech", profile, { kind: "individual" })
  }
  // Comes into one profile in two ways
  add("br-disk", "BR-DISK", HD, { kind: "individual" })
  return [...used.values()]
}

const VIEW: CustomFormatsView = {
  config: { unused: ["imax"], deleteOld: false },
  used: usedFormats(),
  guide: GUIDE_FORMATS,
}

const meta = preview.meta({
  component: CustomFormatsPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("custom-formats"),
  args: { instance: RADARR, data: ready(VIEW), onSave: saves },
})

const page = ({ canvasElement }: PlayContext) => body(canvasElement)

async function openRow(context: PlayContext, name: RegExp) {
  await userEvent.click(await page(context).findByRole("button", { name }))
  return within(await shown(page(context).findByRole("dialog")))
}

/** Waits until the panel is gone; it hides the rest of the page while it slides out. */
async function closed(context: PlayContext) {
  await waitFor(() => expect(page(context).queryByRole("dialog")).toBeNull())
}

const button = (context: PlayContext, name: string | RegExp) =>
  page(context).findByRole("button", { name })

/** Changes a setting and saves, for the stories about a refused save. */
async function saveChange(context: PlayContext) {
  await userEvent.click(
    await page(context).findByRole("checkbox", {
      name: "Delete old custom formats",
    })
  )
  await userEvent.click(await button(context, "Save"))
}

/** Each row says where its custom format comes from: by itself, a group, or a guide profile. */
export const Default = meta.story({
  play: async (context) => {
    await expect(await button(context, /^3D/)).toHaveTextContent(
      `Group: ${UNWANTED.name}`
    )
    await expect(await button(context, /^FreeLeech/)).toHaveTextContent(
      "Added individually"
    )
    await expect(await button(context, /^WEB Tier 01/)).toHaveTextContent(
      `Profiles: ${HD.name}, ${UHD.name}`
    )
    await expect(await button(context, /^IMAX/)).toHaveTextContent("Unused")
    await expect(await button(context, "Save")).toBeDisabled()
  },
})

/** The profiles that use a custom format, how it gets into each, and the way there to change it. */
export const UsedBy = meta.story({
  play: async (context) => {
    const panel = await openRow(context, /^BR-DISK/)
    await expect(
      panel.getByText(`Group: ${UNWANTED.name} · Added individually`)
    ).toBeVisible()
    const profiles = within(
      panel.getByRole("list", { name: "Used by profiles" })
    )
    await expect(
      profiles.getByRole("link", { name: /^HD Bluray/ })
    ).toHaveAttribute(
      "href",
      "/instances/radarr-4k/quality-profiles/hd?part=formats"
    )
    await expect(panel.queryByRole("button", { name: "Remove" })).toBeNull()
  },
})

/** The search also finds the custom formats of a group or a profile, and the row shows which. */
export const Searched = meta.story({
  play: async (context) => {
    await fill(await page(context).findByRole("searchbox"), "streaming")
    await expect(await button(context, /^AMZN/)).toHaveTextContent(
      STREAMING.name
    )
    await expect(
      page(context).queryByRole("button", { name: /^FreeLeech/ })
    ).toBeNull()
  },
})

/** A profile's name finds all it uses. A row that does not name the profile adds it. */
export const SearchedProfile = meta.story({
  play: async (context) => {
    await fill(await page(context).findByRole("searchbox"), "hd bluray")
    await expect(await button(context, /^3D/)).toHaveTextContent(
      `Used by ${HD.name}`
    )
  },
})

/** A cut line shows the source that matched. */
export const SearchedCutLine = meta.story({
  tags: ["behavior"],
  args: {
    data: ready({
      ...VIEW,
      used: [
        {
          id: "tier",
          name: "WEB Tier 01",
          usedBy: ["One", "Two", "Three"].map((profile) => ({
            profile,
            href: "/",
            sources: [{ kind: "guideProfile" }],
          })),
        },
      ],
    }),
  },
  play: async (context) => {
    await expect(await button(context, /^WEB Tier/)).toHaveTextContent(
      "One, Two, and 1 more"
    )
    await fill(page(context).getByRole("searchbox"), "three")
    await expect(await button(context, /^WEB Tier/)).toHaveTextContent(
      "Three, One, and 1 more"
    )
  },
})

/** The page's own words, such as "Group" and "Added individually", are never search results. */
export const NoMatches = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const search = await page(context).findByRole("searchbox")
    // "group" alone is part of some names, such as "Bad Dual Groups"
    for (const term of ["group:", "profile", "individually", "unused"]) {
      await fill(search, term)
      await expect(
        page(context).getByText(`No custom formats match "${term}"`)
      ).toBeVisible()
    }
  },
})

/** Only names are highlighted, also where the page's own words contain the search. */
export const SearchedOwnWords = meta.story({
  tags: ["behavior"],
  args: {
    data: ready({
      ...VIEW,
      used: [
        {
          id: "groupies",
          name: "Groupies",
          usedBy: [
            {
              profile: HD.name,
              href: "/",
              sources: [{ kind: "group", name: UNWANTED.name }],
            },
          ],
        },
      ],
    }),
  },
  play: async (context) => {
    await fill(await page(context).findByRole("searchbox"), "group")
    const row = await button(context, /^Groupies/)
    await expect(row).toHaveTextContent(`Group: ${UNWANTED.name}`)
    const marks = [...row.querySelectorAll("mark")].map((m) => m.textContent)
    await expect(marks).toEqual(["Group"])
  },
})

export const Empty = meta.story({
  args: {
    data: ready({
      ...VIEW,
      config: { unused: [], deleteOld: false },
      used: [],
    }),
  },
  play: async (context) => {
    await expect(
      await page(context).findByText("No custom formats yet")
    ).toBeVisible()
    await expect(page(context).queryByRole("searchbox")).toBeNull()
  },
})

/** What the user adds here is unused; the page's Save stores it. */
export const Added = meta.story({
  tags: ["behavior"],
  args: { onSave: fn(saves) },
  play: async (context) => {
    await userEvent.click(await button(context, "Add custom formats"))
    const picker = within(await shown(page(context).findByRole("dialog")))
    // Already in the instance, through a group
    await expect(
      picker.getByRole("checkbox", { name: "BR-DISK" })
    ).toHaveAttribute("aria-readonly", "true")
    await userEvent.click(picker.getByRole("checkbox", { name: "Remaster" }))
    await userEvent.click(picker.getByRole("button", { name: "Add 1" }))
    await closed(context)
    await expect(await button(context, /^Remaster/)).toHaveTextContent("Unused")
    await userEvent.click(await button(context, "Save"))
    await expect(context.args.onSave).toHaveBeenCalledWith({
      unused: ["imax", "remaster"],
      deleteOld: false,
    })
    await shown(page(context).findByText("radarr-4k: Custom Formats saved"))
  },
})

/** Only a custom format that no profile uses can be removed here. */
export const UnusedPanel = meta.story({
  play: async (context) => {
    const panel = await openRow(context, /^IMAX/)
    await expect(panel.getByRole("button", { name: "Remove" })).toBeVisible()
  },
})

export const UnusedRemoved = meta.story({
  tags: ["behavior"],
  play: async (context) => {
    const panel = await openRow(context, /^IMAX/)
    await userEvent.click(panel.getByRole("button", { name: "Remove" }))
    await closed(context)
    await expect(
      page(context).queryByRole("button", { name: /^IMAX/ })
    ).toBeNull()
    await expect(await button(context, "Save")).toBeEnabled()
  },
})

const refusesTwo = refuses(
  {
    message: "This instance no longer exists.",
    link: { label: "Go to Instances", to: "/instances" },
  },
  {
    field: formatField("imax"),
    message: "The guide no longer has this custom format. Remove it.",
  }
)

/**
 * A row marks each setting that failed. A problem that another page fixes shows at the top with a
 * link there.
 */
export const SaveFailed = meta.story({
  args: { onSave: refusesTwo },
  play: async (context) => {
    await saveChange(context)
    const alert = await page(context).findByRole("alert")
    await expect(alert).toHaveTextContent("Not saved")
    await expect(alert.parentElement).toHaveFocus()
    await expect(
      within(await button(context, /^IMAX/)).getByRole("img", {
        name: "1 error",
      })
    ).toBeVisible()
  },
})

/** The panel of a marked row says what is wrong. */
export const SaveFailedPanel = meta.story({
  tags: ["behavior"],
  args: { onSave: refusesTwo },
  play: async (context) => {
    await saveChange(context)
    await page(context).findByRole("alert")
    const panel = await openRow(context, /^IMAX/)
    await expect(panel.getByText(/The guide no longer/)).toBeVisible()
  },
})

/** The file decides everything, so the checkbox is locked and the buttons are gone. */
export const YamlInstance = meta.story({
  args: { instance: fromYaml(RADARR) },
  play: async (context) => {
    await expect(await page(context).findByText("recyclarr.yml")).toBeVisible()
    await expect(
      page(context).queryByRole("button", { name: "Save" })
    ).toBeNull()
    await expect(
      page(context).queryByRole("button", { name: "Add custom formats" })
    ).toBeNull()
  },
})

/** Syncs skip a custom format whose ID the guide does not have; the row shows the ID. */
export const Skipped = meta.story({
  args: {
    instance: fromYaml(RADARR),
    data: ready({
      ...VIEW,
      used: [
        {
          id: "0a1b2c3d4e5f60718293a4b5c6d7e8f9",
          name: "0a1b2c3d4e5f60718293a4b5c6d7e8f9",
          skipReason: "customFormatReferenceMismatch",
          usedBy: [
            {
              profile: HD.name,
              href: "/instances/radarr-4k/quality-profiles/hd?part=formats",
              sources: [{ kind: "individual" }],
            },
          ],
        },
        ...VIEW.used,
      ],
    }),
  },
  play: async (context) => {
    await expect(await button(context, /^0a1b2c3d/)).toHaveTextContent(
      "Not in the guide"
    )
  },
})

/** An instance from the web UI, whose configuration cannot be edited yet, with nothing set. */
export const NothingConfigured = meta.story({
  args: {
    instance: readOnly(RADARR),
    data: ready({
      config: { unused: [], deleteOld: false },
      used: [],
      guide: [],
    }),
  },
  play: async (context) => {
    await expect(
      await page(context).findByText("No custom formats yet")
    ).toBeVisible()
    await expect(
      page(context).queryByRole("button", { name: "Add custom formats" })
    ).toBeNull()
  },
})

export const YamlPanel = meta.story({
  tags: ["behavior"],
  args: { instance: fromYaml(RADARR) },
  play: async (context) => {
    const panel = await openRow(context, /^IMAX/)
    await expect(panel.queryByRole("button", { name: "Remove" })).toBeNull()
  },
})
