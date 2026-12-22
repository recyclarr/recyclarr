// The guide's quality sizes for stories (TRaSH Guides 246d7a82c)

import type { GuideSize, SizeType } from "./quality-sizes"

/** The largest preferred size each service takes. */
export const RADARR_LIMIT = 1999
export const SONARR_LIMIT = 995

const sizes = (
  minimums: Record<string, number>,
  preferred: number,
  max: number
): GuideSize[] =>
  Object.entries(minimums).map(([quality, min]) => ({
    quality,
    min,
    preferred,
    max,
  }))

export const RADARR_SIZES: SizeType[] = [
  {
    type: "movie",
    sizes: sizes(
      {
        "HDTV-720p": 17.1,
        "WEBDL-720p": 12.5,
        "WEBRip-720p": 12.5,
        "Bluray-720p": 25.7,
        "HDTV-1080p": 33.8,
        "WEBDL-1080p": 12.5,
        "WEBRip-1080p": 12.5,
        "Bluray-1080p": 50.8,
        "Remux-1080p": 102,
        "HDTV-2160p": 85,
        "WEBDL-2160p": 34.5,
        "WEBRip-2160p": 34.5,
        "Bluray-2160p": 102,
        "Remux-2160p": 187.4,
      },
      1999,
      2000
    ),
  },
  {
    type: "sqp-uhd",
    sizes: sizes(
      {
        "WEBDL-1080p": 12.5,
        "WEBRip-1080p": 12.5,
        "Remux-1080p": 136.8,
        "HDTV-2160p": 85,
        "WEBDL-2160p": 34.5,
        "WEBRip-2160p": 34.5,
        "Bluray-2160p": 102,
        "Remux-2160p": 187.4,
      },
      1999,
      2000
    ),
  },
  {
    type: "sqp-streaming",
    sizes: [
      { quality: "WEBDL-720p", min: 12.5, preferred: 84.7, max: 85.7 },
      { quality: "WEBRip-720p", min: 12.5, preferred: 84.7, max: 85.7 },
      { quality: "WEBDL-1080p", min: 12.5, preferred: 101, max: 102 },
      { quality: "WEBRip-1080p", min: 12.5, preferred: 101, max: 102 },
      { quality: "Bluray-720p", min: 25.2, preferred: 101, max: 102 },
      { quality: "Bluray-1080p", min: 33.8, preferred: 153, max: 154 },
      { quality: "WEBDL-2160p", min: 34.5, preferred: 221.2, max: 222.2 },
      { quality: "WEBRip-2160p", min: 34.5, preferred: 221.2, max: 222.2 },
      { quality: "Bluray-2160p", min: 102, preferred: 203.4, max: 204.4 },
    ],
  },
]

const ANIME_QUALITIES = [
  "SDTV",
  "WEBRip-480p",
  "WEBDL-480p",
  "DVD",
  "Bluray-480p",
  "Bluray-576p",
  "HDTV-720p",
  "HDTV-1080p",
  "WEBRip-720p",
  "WEBDL-720p",
  "Bluray-720p",
  "WEBRip-1080p",
  "WEBDL-1080p",
  "Bluray-1080p",
  "Bluray-1080p Remux",
]

export const SONARR_SIZES: SizeType[] = [
  {
    type: "series",
    sizes: sizes(
      {
        "HDTV-720p": 10,
        "HDTV-1080p": 15,
        "WEBRip-720p": 10,
        "WEBDL-720p": 10,
        "Bluray-720p": 17.1,
        "WEBRip-1080p": 15,
        "WEBDL-1080p": 15,
        "Bluray-1080p": 50.4,
        "Bluray-1080p Remux": 69.1,
        "HDTV-2160p": 25,
        "WEBRip-2160p": 25,
        "WEBDL-2160p": 25,
        "Bluray-2160p": 94.6,
        "Bluray-2160p Remux": 187.4,
      },
      995,
      1000
    ),
  },
  {
    type: "anime",
    sizes: sizes(
      Object.fromEntries(ANIME_QUALITIES.map((quality) => [quality, 5])),
      995,
      1000
    ),
  },
]
