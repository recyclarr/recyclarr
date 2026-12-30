import { StatusBadge } from "./status-badge"

// Codes of the sync results (OutcomeCodes on the server) that keep an item from syncing. A code
// missing here still says that syncs skip the item.
const REASONS: Partial<Record<string, string>> = {
  customFormatReferenceMismatch: "Not in the guide",
  customFormatDuplicateName: "Name used twice",
  qualityProfileReferenceMismatch: "Not in the guide",
  qualityProfileDuplicateName: "Name used twice",
  qualityProfileQualitiesRequired: "No qualities",
  qualityProfileQualityDefinitionIgnored: "Needs Sonarr v5",
  qualitySizeDefinitionReferenceMismatch: "Not in the guide",
  qualitySizeGuideReferenceMismatch: "Not in the guide",
  // Short, so the sizes table still fits a phone
  qualitySizeMinimumGreaterThanPreferred: "Min too high",
  qualitySizeUnlimitedPreferredGreaterThanMaximum: "Max too low",
  qualitySizePreferredGreaterThanMaximum: "Max too low",
  mediaNamingReferenceMismatch: "Not in the guide",
}

/**
 * Why syncs skip a configured item, such as a custom format whose ID the guide does not have.
 * `reason` is the code that the sync results use for the same problem; nothing shows without one.
 */
export function SkipBadge(props: { reason?: string }) {
  if (!props.reason) return null
  return (
    <StatusBadge
      tone="attention"
      label={REASONS[props.reason] ?? "Skipped by syncs"}
    />
  )
}
