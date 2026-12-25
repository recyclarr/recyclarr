// Sample profiles for the stories of the profile page. Values are the guide's own (TRaSH Guides
// 246d7a82c).

import type { SortableEntry } from "@/components/ui/sortable-group-list"
import type { GuideGroup } from "@/lib/guide-config"
import { NO_SIZES } from "@/lib/quality-sizes"
import {
  ANIME,
  ANIME_STREAMING,
  AUDIO,
  GUIDE_FORMATS,
  GUIDE_GROUPS,
  HD,
  OWN,
  PROFILE_SCORES,
  STREAMING,
  UHD,
  UNWANTED,
} from "@/lib/sample-config"
import { SONARR_LIMIT, SONARR_SIZES } from "@/lib/sample-sizes"

import {
  EMPTY_PROFILE,
  guideChoice,
  type ProfileFormat,
  type ProfileGroup,
  type ProfileSizes,
  type ProfileView,
  type SingleFormat,
} from "./profile-model"

const quality = (name: string, enabled = false): SortableEntry => ({
  id: name,
  name,
  enabled,
})

const group = (
  name: string,
  members: string[],
  enabled = false
): SortableEntry => ({
  id: name,
  name,
  enabled,
  members: members.map((m) => ({ id: m, name: m })),
})

const RADARR_QUALITIES = [
  "Raw-HD",
  "BR-DISK",
  "Remux-2160p",
  "Bluray-2160p",
  "WEBDL-2160p",
  "WEBRip-2160p",
  "HDTV-2160p",
  "Remux-1080p",
  "Bluray-1080p",
  "WEBDL-1080p",
  "WEBRip-1080p",
  "HDTV-1080p",
  "Bluray-720p",
  "WEBDL-720p",
  "WEBRip-720p",
  "HDTV-720p",
  "Bluray-576p",
  "Bluray-480p",
  "WEBDL-480p",
  "WEBRip-480p",
  "DVD-R",
  "DVD",
  "SDTV",
  "DVDSCR",
  "REGIONAL",
  "TELECINE",
  "TELESYNC",
  "CAM",
  "WORKPRINT",
  "Unknown",
]

const SONARR_QUALITIES = [
  "Bluray-2160p Remux",
  "Bluray-2160p",
  "WEBDL-2160p",
  "WEBRip-2160p",
  "HDTV-2160p",
  "Bluray-1080p Remux",
  "Bluray-1080p",
  "WEBDL-1080p",
  "WEBRip-1080p",
  "HDTV-1080p",
  "Bluray-720p",
  "WEBDL-720p",
  "WEBRip-720p",
  "HDTV-720p",
  "DVD",
  "SDTV",
  "Unknown",
]

const WEB_1080 = group("WEB 1080p", ["WEBRip-1080p", "WEBDL-1080p"], true)

const HD_QUALITIES = [
  quality("Bluray-1080p", true),
  WEB_1080,
  quality("Bluray-720p", true),
  quality("Raw-HD"),
  quality("BR-DISK"),
  quality("Remux-2160p"),
  quality("Bluray-2160p"),
  group("WEB 2160p", ["WEBRip-2160p", "WEBDL-2160p"]),
  quality("HDTV-2160p"),
  quality("Remux-1080p"),
  quality("HDTV-1080p"),
  group("WEB 720p", ["WEBRip-720p", "WEBDL-720p"]),
  quality("HDTV-720p"),
  quality("Bluray-576p"),
  quality("Bluray-480p"),
  group("WEB 480p", ["WEBRip-480p", "WEBDL-480p"]),
  quality("DVD-R"),
  quality("DVD"),
  quality("SDTV"),
]

const SCORES: Record<string, number> = {
  "TrueHD ATMOS": 5000,
  "DTS X": 4500,
  "DTS-HD MA": 2500,
  FLAC: 2250,
  "DD+": 1750,
  DD: 750,
  CRiT: 20,
  BCORE: 15,
  FreeLeech: 1,
}

/** The guide's scores for a custom format, with `fallback` when `SCORES` has none. */
function scoresOf(name: string, fallback?: number): Record<string, number> {
  const score = SCORES[name] ?? fallback
  return score === undefined ? {} : { default: score }
}

/** The groups that other profiles of the instance use. */
const INSTANCE_GROUPS = [UNWANTED, STREAMING, AUDIO, ANIME_STREAMING]

/** The guide's groups as a profile sees them. */
const groupsFor = (profileId: string): ProfileGroup[] =>
  GUIDE_GROUPS.map((group) => ({
    id: group.id,
    name: group.name,
    formats: group.members.map((m) => ({
      ...m,
      scores: scoresOf(m.name, group === UNWANTED ? -10000 : undefined),
    })),
    suggested: group.suggestedProfiles.includes(profileId),
    inInstance: INSTANCE_GROUPS.includes(group),
  }))

export const FREELEECH = { id: "freeleech", name: "FreeLeech" }
const X265 = { id: "x265-hd-", name: "x265 (HD)" }
const IMAX = { id: "imax", name: "IMAX" }

/** The custom formats that sync, through a group or by themselves. */
const INSTANCE_FORMATS = new Set([
  ...[FREELEECH, X265, IMAX].map((f) => f.id),
  ...INSTANCE_GROUPS.flatMap((g) => g.members)
    .filter((m) => m.required || m.onByDefault)
    .map((m) => m.id),
])

const SINGLE_FORMATS = GUIDE_FORMATS.map((f): SingleFormat => ({
  ...f,
  scores: scoresOf(f.name, f.category === "Unwanted" ? -10000 : undefined),
  inInstance: INSTANCE_FORMATS.has(f.id),
}))

/** The groups a new guide profile starts with, as the guide has them. */
const startGroups = (...groups: GuideGroup[]) =>
  groupsFor(HD.id)
    .filter((g) => groups.some((s) => s.id === g.id))
    .map((g) => ({ id: g.id, included: guideChoice(g) }))

const guideFormats = (profileId: string): ProfileFormat[] =>
  Object.entries(PROFILE_SCORES[profileId]).map(([name, score]) => ({
    id: name,
    name,
    scores: { default: score },
  }))

/** A Radarr profile from the guide with its groups, and one custom format the user added. */
export const HD_VIEW: ProfileView = {
  config: {
    ...EMPTY_PROFILE,
    formats: [FREELEECH.id],
    groups: startGroups(UNWANTED, STREAMING),
  },
  guide: {
    name: HD.name,
    language: "Original",
    qualities: HD_QUALITIES,
    upgrades: true,
    untilQuality: "Bluray-1080p",
    untilScore: 10000,
    minScore: 0,
    minUpgradeScore: 1,
  },
  takenNames: [UHD.name, ANIME.name, OWN.name],
  serviceQualities: RADARR_QUALITIES,
  languages: ["Any", "Original", "English", "French", "German", "Japanese"],
  scoreSets: [
    "default",
    "anime-radarr",
    "french-multi-vf",
    "german",
    "sqp-1-1080p",
  ],
  groups: groupsFor(HD.id),
  formats: SINGLE_FORMATS,
  guideFormats: guideFormats(HD.id),
  sizes: { kind: "shared", instanceType: "movie" },
}

/** The groups of `HD_VIEW` with the user's own choices: without Extras, and with Scene. */
export const CUSTOMIZED_GROUPS = HD_VIEW.config.groups.map((g) =>
  g.id === UNWANTED.id
    ? {
        ...g,
        included: UNWANTED.members
          .filter((m) => m.name === "Scene" || m.onByDefault)
          .filter((m) => m.name !== "Extras")
          .map((m) => m.id),
      }
    : g
)

/** A Radarr profile of the user's own: nothing comes from the guide. */
export const OWN_VIEW: ProfileView = {
  ...HD_VIEW,
  config: {
    ...EMPTY_PROFILE,
    name: OWN.name,
    qualities: [
      quality("Bluray-720p", true),
      group("WEB 720p", ["WEBDL-720p", "WEBRip-720p"], true),
      quality("HDTV-720p", true),
    ],
    upgrades: true,
    untilQuality: "Bluray-720p",
  },
  guide: undefined,
  groups: groupsFor(OWN.id),
  takenNames: [HD.name, UHD.name, ANIME.name],
  guideFormats: [],
}

const SONARR_WEB: SortableEntry[] = [
  WEB_1080,
  quality("Bluray-1080p Remux"),
  quality("Bluray-1080p"),
  quality("HDTV-1080p"),
  quality("Bluray-720p"),
  group("WEB 720p", ["WEBRip-720p", "WEBDL-720p"]),
  quality("HDTV-720p"),
  quality("DVD"),
  quality("SDTV"),
]

export const SIZES_PER_PROFILE = {
  kind: "perProfile",
  types: SONARR_SIZES,
  preferredLimit: SONARR_LIMIT,
  instanceSizes: { ...NO_SIZES, type: "series" },
} satisfies ProfileSizes

/** A Sonarr v5 profile from the guide, which brings its own quality sizes. */
export const WEB_VIEW: ProfileView = {
  ...HD_VIEW,
  config: { ...EMPTY_PROFILE, formats: [FREELEECH.id] },
  guide: {
    name: "WEB-1080p",
    qualities: SONARR_WEB,
    upgrades: true,
    untilQuality: "WEB 1080p",
    untilScore: 10000,
    minScore: 0,
    minUpgradeScore: 1,
  },
  serviceQualities: SONARR_QUALITIES,
  languages: undefined,
  scoreSets: ["default", "anime-sonarr", "french-multi-vf", "german"],
  sizes: { ...SIZES_PER_PROFILE, guideType: "series" },
}

/** A Sonarr v5 profile of the user's own, which uses the instance's sizes. */
export const OWN_SONARR_VIEW: ProfileView = {
  ...WEB_VIEW,
  config: OWN_VIEW.config,
  guide: undefined,
  guideFormats: [],
  sizes: SIZES_PER_PROFILE,
}
