import type {
  CustomFormatSourceResponse,
  InstanceConfigurationResponse,
} from "@/api/generated/recyclarr"
import { profileHref } from "@/pages/quality-profiles/profile-from-api"

import type { CustomFormatsView, Source } from "./custom-formats-model"

/** The server can add kinds that this version of the page does not know; those do not show. */
function sourceOf({ kind, group }: CustomFormatSourceResponse): Source[] {
  if (kind === "group" && group) return [{ kind, name: group.name }]
  if (kind === "individual" || kind === "guideProfile") return [{ kind }]
  return []
}

/**
 * `used` also holds the custom formats of no profile, since only there they can say why syncs skip
 * them; `unused` is for changing them, which the server cannot store yet.
 */
export const customFormatsView = (
  instance: string,
  configuration: InstanceConfigurationResponse
): CustomFormatsView => ({
  config: { unused: [], deleteOld: configuration.deleteOldCustomFormats },
  used: configuration.customFormats.map((format) => ({
    id: format.trashId,
    name: format.name ?? format.trashId,
    skipReason: format.skipReason ?? undefined,
    usedBy: format.usedBy.map(({ profile, sources }) => ({
      profile,
      href: `${profileHref(instance, profile)}?part=formats`,
      sources: sources.flatMap(sourceOf),
    })),
  })),
  guide: [],
})
