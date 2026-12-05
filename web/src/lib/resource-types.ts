import type { BlockingPipeline } from "@/api/generated/recyclarr"

/**
 * The display name of each resource type a sync manages, keyed by its property in a sync
 * result's `pipelines`, in the order pages list them. Names are proper nouns, capitalized as in
 * Sonarr and Radarr, also mid-sentence. The server calls these pipelines; the UI never shows that
 * word.
 */
export const RESOURCE_TYPES = {
  customFormats: "Custom Formats",
  qualityProfiles: "Quality Profiles",
  qualitySizes: "Quality Sizes",
  naming: "Media Naming",
  mediaManagement: "Media Management",
} as const

export type ResourceTypeKey = keyof typeof RESOURCE_TYPES

/** The resource type a `blockedBy` value names. */
export const BLOCKING_RESOURCE_TYPES: Record<
  BlockingPipeline,
  ResourceTypeKey
> = {
  customFormat: "customFormats",
  qualityProfile: "qualityProfiles",
  qualitySize: "qualitySizes",
  mediaNaming: "naming",
  mediaManagement: "mediaManagement",
}
