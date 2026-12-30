import { expect, screen } from "storybook/test"

import { fromYaml, RADARR, readOnly, SONARR_V5 } from "@/lib/sample-config"
import { inApp, PAGE_PARAMETERS, ready } from "@/lib/story-config"

import preview from "../../../.storybook/preview"
import {
  MediaManagementPage,
  type MediaManagementView,
} from "./media-management-page"

// Names and patterns are the guide's own (TRaSH Guides 246d7a82c)
const RADARR_VIEW: MediaManagementView = {
  naming: [
    { setting: "renameMovies", value: "Yes" },
    {
      setting: "movieFolderFormat",
      value: "default",
      pattern: "{Movie CleanTitle} ({Release Year})",
    },
    {
      setting: "standardMovieFormat",
      value: "plex-imdb",
      pattern:
        "{Movie CleanTitle} {(Release Year)} {imdb-{ImdbId}} - {edition-{Edition Tags}} {[MediaInfo 3D]}{[Custom Formats]}{[Quality Full]}{[Mediainfo AudioCodec}{ Mediainfo AudioChannels]}{[MediaInfo VideoDynamicRangeType]}{[Mediainfo VideoCodec]}{-Release Group}",
    },
  ],
  fileManagement: [{ setting: "propersAndRepacks", value: "Do not prefer" }],
}

const SONARR_VIEW: MediaManagementView = {
  naming: [
    { setting: "renameEpisodes", value: "Yes" },
    {
      setting: "seriesFolderFormat",
      value: "plex-tvdb",
      pattern: "{Series CleanTitleWithoutYear} {(Series Year)} {tvdb-{TvdbId}}",
    },
    {
      setting: "seasonFolderFormat",
      value: "default",
      pattern: "Season {season:00}",
    },
    {
      setting: "standardEpisodeFormat",
      value: "default",
      pattern:
        "{Series CleanTitleWithoutYear} {(Series Year)} - S{season:00}E{episode:00} - {Episode CleanTitle:90} {[Custom Formats]}{[Quality Full]}{[Mediainfo AudioCodec}{ Mediainfo AudioChannels]}{[MediaInfo VideoDynamicRangeType]}{[Mediainfo VideoCodec]}{-Release Group}",
    },
    {
      setting: "dailyEpisodeFormat",
      value: "original",
      pattern: "{Original Title}",
    },
    { setting: "animeEpisodeFormat" },
  ],
  fileManagement: [{ setting: "propersAndRepacks" }],
}

const meta = preview.meta({
  component: MediaManagementPage,
  parameters: PAGE_PARAMETERS,
  decorators: inApp("media-management"),
  args: { instance: fromYaml(RADARR), data: ready(RADARR_VIEW) },
})

export const Radarr = meta.story({
  play: async () => {
    await expect(await screen.findByDisplayValue("plex-imdb")).toBeVisible()
    await expect(
      screen.getByText("{Movie CleanTitle} ({Release Year})")
    ).toBeVisible()
  },
})

/** Sonarr has more formats; the ones the file leaves out are not managed. */
export const Sonarr = meta.story({
  args: { instance: fromYaml(SONARR_V5), data: ready(SONARR_VIEW) },
  play: async () => {
    await expect(await screen.findByText("Season folder format")).toBeVisible()
    await expect(screen.getAllByDisplayValue("Not managed")).toHaveLength(2)
  },
})

/** Syncs skip a format whose name the guide does not have, so there is no pattern to show. */
export const NotInGuide = meta.story({
  args: {
    data: ready({
      ...RADARR_VIEW,
      naming: RADARR_VIEW.naming.map((setting) =>
        setting.setting === "standardMovieFormat"
          ? {
              setting: setting.setting,
              value: "plex-imbd",
              skipReason: "mediaNamingReferenceMismatch",
            }
          : setting
      ),
    }),
  },
  play: async () => {
    await expect(await screen.findByText("Not in the guide")).toBeVisible()
  },
})

/** An instance from the web UI, whose configuration cannot be edited yet, with nothing set. */
export const NothingConfigured = meta.story({
  args: {
    instance: readOnly(RADARR),
    data: ready({
      naming: RADARR_VIEW.naming.map(({ setting }) => ({ setting })),
      fileManagement: [{ setting: "propersAndRepacks" }],
    }),
  },
  play: async () => {
    await expect(
      await screen.findAllByDisplayValue("Not managed")
    ).toHaveLength(4)
  },
})
