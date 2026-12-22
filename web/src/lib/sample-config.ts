// Sample configuration for the stories of the configuration pages. Names, flags, scores, and sizes
// are the guide's own (TRaSH Guides 246d7a82c).

import type { ConfigInstance } from "@/components/config-page"

import type {
  GroupMember,
  GuideCustomFormat,
  GuideGroup,
  ProfileRef,
} from "./guide-config"

export const RADARR: ConfigInstance = {
  name: "radarr-4k",
  service: "radarr",
  version: "6.0.4",
}
export const SONARR_V4: ConfigInstance = {
  name: "sonarr-main",
  service: "sonarr",
  version: "4.0.10",
}
export const SONARR_V5: ConfigInstance = {
  name: "sonarr-main",
  service: "sonarr",
  version: "5.0.1",
}

export const fromYaml = (instance: ConfigInstance): ConfigInstance => ({
  ...instance,
  file: "recyclarr.yml",
})

export const neverConnected = (instance: ConfigInstance): ConfigInstance => ({
  ...instance,
  version: undefined,
})

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-")

export const HD: ProfileRef = { id: "hd", name: "HD Bluray + WEB" }
export const UHD: ProfileRef = { id: "uhd", name: "UHD Bluray + WEB" }
export const ANIME: ProfileRef = { id: "anime", name: "[Anime] Remux-1080p" }
/** A profile of the user's own, not from the guide. */
export const OWN: ProfileRef = { id: "own", name: "Kids 720p" }

export const PROFILES = [HD, UHD, ANIME, OWN]

const formats = (category: string | undefined, names: string[]) =>
  names.map((name): GuideCustomFormat => ({ id: slug(name), name, category }))

export const GUIDE_FORMATS: GuideCustomFormat[] = [
  ...formats("Unwanted", [
    "BR-DISK",
    "LQ",
    "LQ (Release Title)",
    "3D",
    "Extras",
    "Upscaled",
    "Sing-Along Versions",
    "Black and White Editions",
    "Bad Dual Groups",
    "AV1",
    "x265 (HD)",
  ]),
  ...formats("Movie Versions", [
    "4K Remaster",
    "Criterion Collection",
    "Remaster",
    "Special Edition",
    "IMAX",
    "Hybrid",
  ]),
  ...formats("Audio Formats", [
    "TrueHD ATMOS",
    "DTS X",
    "DTS-HD MA",
    "FLAC",
    "DD+",
    "DD",
  ]),
  ...formats("HDR Formats", ["HDR"]),
  ...formats("Streaming Services", ["AMZN", "NF", "CRiT", "BCORE"]),
  ...formats(undefined, ["FreeLeech"]),
]

type Flags = Partial<Pick<GroupMember, "required" | "onByDefault">>

const members = (names: string[], flags: Flags = {}) =>
  names.map((name): GroupMember => ({
    id: slug(name),
    name,
    required: false,
    onByDefault: false,
    ...flags,
  }))

const group = (
  id: string,
  name: string,
  onByDefault: boolean,
  suggested: ProfileRef[],
  groupMembers: GroupMember[]
): GuideGroup => ({
  id,
  name,
  onByDefault,
  members: groupMembers,
  suggestedProfiles: suggested.map((p) => p.id),
})

export const UNWANTED = group(
  "unwanted",
  "[Unwanted] Unwanted Formats",
  true,
  [HD, UHD],
  [
    ...members(
      [
        "3D",
        "AV1",
        "Bad Dual Groups",
        "Black and White Editions",
        "BR-DISK",
        "Extras",
        "Generated Dynamic HDR",
        "Line/Mic Dubbed",
        "LQ",
        "LQ (Release Title)",
      ],
      { onByDefault: true }
    ),
    ...members(["No-RlsGroup", "Obfuscated", "Retags", "Scene"]),
    ...members(["Sing-Along Versions", "Upscaled"], { onByDefault: true }),
  ]
)

export const AUDIO = group(
  "audio",
  "[Audio] Audio Formats",
  true,
  [UHD],
  [
    ...members(
      [
        "TrueHD ATMOS",
        "DTS X",
        "ATMOS (undefined)",
        "DD+ ATMOS",
        "TrueHD",
        "DTS-HD MA",
        "FLAC",
        "PCM",
        "DTS-HD HRA",
        "DD+",
        "DTS-ES",
        "DTS",
        "AAC",
        "DD",
      ],
      { required: true, onByDefault: true }
    ),
    ...members(["MP3", "Opus"]),
  ]
)

export const MOVIE_VERSIONS = group(
  "movie-versions",
  "[Optional] Movie Versions",
  false,
  [HD, UHD],
  members([
    "4K Remaster",
    "Criterion Collection",
    "Hybrid",
    "IMAX",
    "IMAX Enhanced",
    "Masters of Cinema",
    "Open Matte",
    "Remaster",
    "Special Edition",
    "Theatrical Cut",
    "Vinegar Syndrome",
  ])
)

export const STREAMING = group(
  "streaming",
  "[Streaming Services] General",
  true,
  [HD, UHD],
  members(
    ["AMZN", "ATVP", "BCORE", "CRiT", "DSNP", "HMAX", "Hulu", "iT", "MA", "NF"],
    { required: true, onByDefault: true }
  )
)

export const AUDIO_CHANNELS = group(
  "audio-channels",
  "[Audio] Audio Channels",
  false,
  [HD, UHD],
  members(["1.0 Mono", "2.0 Stereo", "5.1 Surround", "7.1 Surround"])
)

export const ANIME_STREAMING = group(
  "streaming-anime",
  "[Streaming Services] Anime",
  false,
  [ANIME],
  members(["VRV"], { required: true, onByDefault: true })
)

export const GUIDE_GROUPS = [
  UNWANTED,
  STREAMING,
  AUDIO,
  MOVIE_VERSIONS,
  AUDIO_CHANNELS,
  ANIME_STREAMING,
]

const WEB_TIERS = {
  "WEB Tier 01": 1700,
  "WEB Tier 02": 1650,
  "WEB Tier 03": 1600,
}
const REPACKS = { "Repack/Proper": 5, Repack2: 6, Repack3: 7 }

/** The custom formats that each guide profile brings, with the guide's scores. */
export const PROFILE_SCORES: Record<string, Record<string, number>> = {
  hd: {
    "HD Bluray Tier 01": 1800,
    "HD Bluray Tier 02": 1750,
    "HD Bluray Tier 03": 1700,
    ...WEB_TIERS,
    ...REPACKS,
  },
  uhd: {
    "UHD Bluray Tier 01": 1800,
    "UHD Bluray Tier 02": 1750,
    "UHD Bluray Tier 03": 1700,
    ...WEB_TIERS,
    ...REPACKS,
  },
  anime: {
    "Anime BD Tier 01": 1400,
    "Anime BD Tier 02": 1300,
    "Anime BD Tier 03": 1200,
    "Anime Web Tier 01": 600,
    "Anime Web Tier 02": 500,
    "Anime Raws": -10000,
    "Anime LQ Groups": -10000,
    v0: -51,
    v1: 1,
    v2: 2,
    "Dubs Only": -10000,
  },
}
