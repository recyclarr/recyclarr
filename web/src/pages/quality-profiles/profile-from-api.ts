import { deepEqual } from "@tanstack/react-router"

import type {
  ConfiguredCustomFormatResponse,
  InstanceConfigurationResponse,
  InstanceQualityProfileResponse,
  InstanceQualitySizesResponse,
  ProfileQualityResponse,
  ProfileQualitySizesResponse,
} from "@/api/generated/recyclarr"
import type { Retry } from "@/components/config-page"
import type { SwitchItem } from "@/components/switch-button"
import type { SortableEntry } from "@/components/ui/sortable-group-list"
import { FAILURE_REASONS } from "@/lib/instance-display"
import { sizesInUse } from "@/lib/quality-sizes"
import { profileHref } from "@/navigation"

import {
  DEFAULT_SCORE_SET,
  type GuideProfile,
  type PartKey,
  type ProfileConfig,
  type ProfileFormat,
  type ProfileGroup,
  type ProfileSizes,
  type ProfileView,
} from "./profile-model"
import type { QualityProfilesView } from "./quality-profiles-page"

/** How a profile uses a custom format, or undefined when it does not. */
const useOf = (format: ConfiguredCustomFormatResponse, profile: string) =>
  format.usedBy.find((use) => use.profile === profile)

export function profilesView(
  instance: string,
  { qualityProfiles, customFormats }: InstanceConfigurationResponse
): QualityProfilesView {
  return {
    profiles: qualityProfiles.map((profile, index) => ({
      id: String(index),
      name: profile.name,
      href: profileHref(instance, profile.name),
      fromGuide: Boolean(profile.guideProfile),
      customFormats: customFormats.filter((f) => useOf(f, profile.name)).length,
      skipReason: profile.skipReason ?? undefined,
    })),
    guide: [],
  }
}

/**
 * The pages that a profile's page switches between, each opened at `part`. Profiles that share a
 * name share a page, so it is there once.
 */
export function profilePages(
  instance: string,
  { qualityProfiles }: InstanceConfigurationResponse,
  part?: PartKey
): SwitchItem[] {
  const names = new Set(qualityProfiles.map((profile) => profile.name))
  const search = part ? `?part=${part}` : ""
  return [...names].map((name) => ({
    name,
    href: profileHref(instance, name) + search,
  }))
}

type Setting<T> = { value?: T | null; guideValue?: T | null }

/** The value of a setting where it is not the guide's. */
const own = <T>({ value, guideValue }: Setting<T>) =>
  deepEqual(value ?? undefined, guideValue ?? undefined)
    ? undefined
    : (value ?? undefined)

const entries = (qualities: ProfileQualityResponse[]): SortableEntry[] =>
  qualities.map(({ name, enabled, qualities: members }) => ({
    id: name,
    name,
    enabled,
    ...(members.length > 0 && {
      members: members.map((member) => ({ id: member, name: member })),
    }),
  }))

function guideOf(
  profile: InstanceQualityProfileResponse
): GuideProfile | undefined {
  if (!profile.guideProfile) return undefined
  const { trashId, name } = profile.guideProfile
  return {
    name: name ?? trashId,
    language: profile.language.guideValue ?? undefined,
    qualities: entries(profile.qualities.guideValue ?? []),
    upgrades: profile.upgradeAllowed.guideValue ?? undefined,
    untilQuality: profile.upgradeUntilQuality.guideValue ?? undefined,
    untilScore: profile.upgradeUntilScore.guideValue ?? undefined,
    minUpgradeScore: profile.minUpgradeFormatScore.guideValue ?? undefined,
    minScore: profile.minFormatScore.guideValue ?? undefined,
    scoreSet: profile.scoreSet.guideValue ?? undefined,
  }
}

/** A custom format with the guide's score for the profile's score set, the only one that applies. */
const formatOf = (
  { trashId, name }: { trashId: string; name?: string | null },
  used?: ConfiguredCustomFormatResponse,
  guideScore?: number | null
): ProfileFormat => ({
  id: trashId,
  name: name ?? trashId,
  scores: typeof guideScore === "number" ? { default: guideScore } : {},
  skipReason: used?.skipReason ?? undefined,
})

function sizesOf(
  sizes: ProfileQualitySizesResponse,
  list: InstanceQualitySizesResponse[],
  retry: Omit<Retry, "reason">
): ProfileSizes {
  const { id, name, source, unknownReason, skipReason } = sizes
  if (unknownReason) {
    return {
      state: "unknown",
      reason: FAILURE_REASONS[unknownReason],
      ...retry,
    }
  }
  return {
    state: "known",
    inUse: id && name ? sizesInUse({ id, name }, list) : undefined,
    source: source ?? undefined,
    skipReason: skipReason ?? undefined,
  }
}

/**
 * A profile as its page shows it. The server gives the values that syncs apply beside the guide's,
 * and the page keeps only the ones that differ from the guide. `retry` asks the server for the
 * quality sizes again when it could not tell which ones apply.
 */
export function profileView(
  profile: InstanceQualityProfileResponse,
  options: {
    languages: ProfileView["languages"]
    customFormats: ConfiguredCustomFormatResponse[]
    qualitySizes: InstanceQualitySizesResponse[]
    retry: Omit<Retry, "reason">
  }
): ProfileView {
  const guide = guideOf(profile)
  const uses = options.customFormats.flatMap((format) => {
    const use = useOf(format, profile.name)
    return use ? [{ format, use }] : []
  })
  const used = (id: string) => uses.find((u) => u.format.trashId === id)
  const formatsFrom = (kind: string) =>
    uses
      .filter(({ use }) => use.sources.some((s) => s.kind === kind))
      .map(({ format, use }) => formatOf(format, format, use.guideScore))
  const groups = profile.groups.map((group): ProfileGroup => ({
    id: group.trashId,
    name: group.name,
    formats: group.members.map((member) => ({
      ...formatOf(
        member,
        used(member.trashId)?.format,
        used(member.trashId)?.use.guideScore
      ),
      required: member.required,
      onByDefault: member.onByDefault,
    })),
  }))
  const formats = formatsFrom("individual")
  const reset = profile.resetUnmatchedScores
  const qualities = own(profile.qualities)
  const config: ProfileConfig = {
    name: profile.name === guide?.name ? undefined : profile.name,
    language: own(profile.language),
    qualities: qualities && entries(qualities),
    othersFirst: profile.qualitySort === "bottom",
    upgrades: own(profile.upgradeAllowed),
    untilQuality: own(profile.upgradeUntilQuality),
    untilScore: own(profile.upgradeUntilScore)?.toString(),
    minUpgradeScore: own(profile.minUpgradeFormatScore)?.toString(),
    minScore: own(profile.minFormatScore)?.toString(),
    scoreSet: own(profile.scoreSet),
    resetOthers: reset.enabled,
    resetExcept: reset.except.join("\n"),
    resetExceptPatterns: reset.exceptPatterns.join("\n"),
    formats: formats.map((f) => f.id),
    groups: profile.groups.map(({ trashId, members }) => ({
      id: trashId,
      included: members
        .filter((m) => m.included && !m.required)
        .map((m) => m.trashId),
    })),
    scores: Object.fromEntries(
      uses.flatMap(({ format, use }) => {
        const score = own({ value: use.score, guideValue: use.guideScore })
        return score === undefined ? [] : [[format.trashId, String(score)]]
      })
    ),
  }
  return {
    config,
    guide,
    takenNames: [],
    languages: options.languages,
    scoreSets: [DEFAULT_SCORE_SET],
    groups,
    formats,
    guideFormats: formatsFrom("guideProfile"),
    sizes: profile.qualitySizes
      ? sizesOf(profile.qualitySizes, options.qualitySizes, options.retry)
      : undefined,
  }
}
