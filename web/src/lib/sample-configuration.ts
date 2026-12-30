import type {
  InstanceConfigurationResponse,
  InstanceQualityProfileResponse,
  InstanceQualitySizesResponse,
  ProfileQualitySizesResponse,
} from "@/api/generated/recyclarr"

/** A set of sizes as the server lists it, with one changed value. */
export const SERIES_SIZES_RESPONSE: InstanceQualitySizesResponse = {
  id: "series-guide",
  name: "series",
  qualities: [
    {
      name: "WEBDL-1080p",
      min: { value: 20, guideValue: 15 },
      preferred: { value: 995, guideValue: 995 },
      max: {},
    },
  ],
}

const KNOWN_SIZES: ProfileQualitySizesResponse = {
  id: SERIES_SIZES_RESPONSE.id,
  name: SERIES_SIZES_RESPONSE.name,
  source: "guideProfile",
}

const WEB_1080P: InstanceQualityProfileResponse = {
  name: "WEB-1080p Kids",
  guideProfile: { trashId: "web-1080p", name: "WEB-1080p" },
  upgradeAllowed: { value: true, guideValue: true },
  upgradeUntilQuality: { value: "WEB 1080p", guideValue: "WEB 1080p" },
  upgradeUntilScore: { value: 5000, guideValue: 10000 },
  minFormatScore: { value: 0, guideValue: 0 },
  minUpgradeFormatScore: { value: 1, guideValue: 1 },
  scoreSet: {},
  language: {},
  qualities: {
    value: [
      {
        name: "WEB 1080p",
        enabled: true,
        qualities: ["WEBDL-1080p", "WEBRip-1080p"],
      },
    ],
    guideValue: [
      {
        name: "WEB 1080p",
        enabled: true,
        qualities: ["WEBDL-1080p", "WEBRip-1080p"],
      },
    ],
  },
  qualitySort: "top",
  resetUnmatchedScores: { enabled: false, except: [], exceptPatterns: [] },
  qualitySizes: KNOWN_SIZES,
  groups: [
    {
      trashId: "unwanted",
      name: "Unwanted Formats",
      members: [
        {
          trashId: "br-disk",
          name: "BR-DISK",
          required: true,
          onByDefault: true,
          included: true,
        },
        {
          trashId: "extras",
          name: "Extras",
          required: false,
          onByDefault: true,
          included: false,
        },
      ],
    },
  ],
}

/** The configuration of a Sonarr instance, as the server returns it. */
export const SONARR_CONFIGURATION: InstanceConfigurationResponse = {
  defaultQualitySizes: SERIES_SIZES_RESPONSE,
  qualityProfiles: [WEB_1080P],
  customFormats: [
    {
      trashId: "br-disk",
      name: "BR-DISK",
      usedBy: [
        {
          profile: WEB_1080P.name,
          score: -500,
          guideScore: -10000,
          sources: [
            {
              kind: "group",
              group: { trashId: "unwanted", name: "Unwanted Formats" },
            },
          ],
        },
      ],
    },
    {
      trashId: "gone-from-guide",
      skipReason: "customFormatReferenceMismatch",
      usedBy: [
        {
          profile: WEB_1080P.name,
          score: 10,
          sources: [{ kind: "individual" }],
        },
      ],
    },
  ],
  deleteOldCustomFormats: true,
  mediaManagement: {
    propersAndRepacks: "doNotPrefer",
    naming: [
      { setting: "renameEpisodes", value: "true" },
      { setting: "seriesFolderFormat", value: "default", pattern: "{Series}" },
      { setting: "seasonFolderFormat" },
    ],
  },
}

/** `SONARR_CONFIGURATION` while Sonarr does not answer: only it tells which sizes a profile uses. */
export const SONARR_CONFIGURATION_OFFLINE: InstanceConfigurationResponse = {
  ...SONARR_CONFIGURATION,
  qualityProfiles: [
    {
      ...WEB_1080P,
      qualitySizes: { unknownReason: "serviceUnavailable" },
    },
  ],
}
