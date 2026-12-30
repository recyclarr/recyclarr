import type { ReactNode } from "react"
import { getRouteApi } from "@tanstack/react-router"

import type { SupportedServices } from "@/api/generated/recyclarr"
import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import {
  useConnectAgain,
  useInstanceConfig,
  type InstanceConfig,
} from "@/hooks/use-instance-config"
import { configInstance } from "@/lib/config-instance"
import { sizesInUse } from "@/lib/quality-sizes"
import { instanceHref } from "@/navigation"
import { customFormatsView } from "@/pages/custom-formats/custom-formats-from-api"
import { CustomFormatsPage } from "@/pages/custom-formats/custom-formats-page"
import { mediaManagementView } from "@/pages/media-management/media-management-from-api"
import { MediaManagementPage } from "@/pages/media-management/media-management-page"
import {
  profilesView,
  profileView,
} from "@/pages/quality-profiles/profile-from-api"
import type { ProfileView } from "@/pages/quality-profiles/profile-model"
import { ProfilePage } from "@/pages/quality-profiles/profile-page"
import { QualityProfilesPage } from "@/pages/quality-profiles/quality-profiles-page"
import { QualitySizesPage } from "@/pages/quality-sizes-page"

const profilesApi = getRouteApi("/app/instances/$name/quality-profiles")
const profileApi = getRouteApi("/app/instances/$name/quality-profiles/$profile")
const formatsApi = getRouteApi("/app/instances/$name/custom-formats")
const sizesApi = getRouteApi("/app/instances/$name/quality-sizes")
const mediaApi = getRouteApi("/app/instances/$name/media-management")

/** The pages are read-only, so nothing calls this until the server can store changes. */
const notStored = () =>
  Promise.reject(new Error("Recyclarr cannot store this change yet."))
const nothing = () => undefined

/** `data` with its value turned into what a page shows. */
const mapped = <T, V>(
  data: ConfigData<T>,
  view: (value: T) => V
): ConfigData<V> =>
  data.state === "ready" ? { state: "ready", value: view(data.value) } : data

/**
 * A page of an instance's configuration, which needs the instance first: until it has loaded, the
 * page shows only its title and the instance's name from the address.
 */
function InstanceConfigPage(props: {
  name: string
  title: string
  children: (
    instance: ConfigInstance,
    config: ConfigData<InstanceConfig>
  ) => ReactNode
}) {
  const { live, config } = useInstanceConfig(props.name)
  if (live.state !== "ready") {
    return (
      <ConfigPage
        title={props.title}
        instance={{ name: props.name }}
        data={live}
      >
        {() => null}
      </ConfigPage>
    )
  }
  return props.children(configInstance(live.value), config)
}

export function QualityProfilesRoute() {
  const { name } = profilesApi.useParams()
  return (
    <InstanceConfigPage name={name} title="Quality Profiles">
      {(instance, config) => (
        <QualityProfilesPage
          instance={instance}
          data={mapped(config, ({ configuration }) =>
            profilesView(instance.name, configuration)
          )}
          onAdd={notStored}
          onCreate={nothing}
        />
      )}
    </InstanceConfigPage>
  )
}

/**
 * The languages each service's profiles can have, absent where profiles have none. Radarr's list
 * is empty because the page is read-only and nothing can pick from it yet.
 */
const PROFILE_LANGUAGES: Record<SupportedServices, ProfileView["languages"]> = {
  radarr: [],
  sonarr: undefined,
}

const UNKNOWN_PROFILE = "This instance has no quality profile with this name."

/**
 * One quality profile; `?part=` names the open part. Opening a part replaces the history entry, so
 * Back leaves the page instead of stepping through parts.
 */
export function ProfileRoute() {
  const { name, profile } = profileApi.useParams()
  return (
    <InstanceConfigPage name={name} title="Quality profile">
      {(instance, config) => (
        <OpenProfile
          key={profile}
          instance={instance}
          config={config}
          profileName={profile}
        />
      )}
    </InstanceConfigPage>
  )
}

function OpenProfile(props: {
  instance: ConfigInstance
  config: ConfigData<InstanceConfig>
  profileName: string
}) {
  const { instance, config } = props
  const { part } = profileApi.useSearch()
  const navigate = profileApi.useNavigate()
  const loaded = config.state === "ready" ? config.value : undefined
  const profile = loaded?.configuration.qualityProfiles.find(
    (p) => p.name === props.profileName
  )
  const retry = useConnectAgain(
    instance.name,
    part === "sizes" && Boolean(profile?.qualitySizes?.unknownReason)
  )

  function data(): ConfigData<ProfileView> {
    if (config.state !== "ready") return config
    if (!profile) return { state: "failed", reason: UNKNOWN_PROFILE, ...retry }
    const { configuration, qualitySizes } = config.value
    return {
      state: "ready",
      value: profileView(profile, {
        languages: PROFILE_LANGUAGES[instance.service],
        customFormats: configuration.customFormats,
        qualitySizes,
        retry,
      }),
    }
  }

  return (
    <ProfilePage
      instance={instance}
      data={data()}
      part={part}
      onPartChange={(next) =>
        void navigate({ search: { part: next }, replace: true })
      }
      links={{ qualitySizes: instanceHref(instance.name, "quality-sizes") }}
      onSave={notStored}
      onDeleted={nothing}
    />
  )
}

export function CustomFormatsRoute() {
  const { name } = formatsApi.useParams()
  return (
    <InstanceConfigPage name={name} title="Custom Formats">
      {(instance, config) => (
        <CustomFormatsPage
          instance={instance}
          data={mapped(config, ({ configuration }) =>
            customFormatsView(instance.name, configuration)
          )}
          onSave={notStored}
        />
      )}
    </InstanceConfigPage>
  )
}

export function QualitySizesRoute() {
  const { name } = sizesApi.useParams()
  return (
    <InstanceConfigPage name={name} title="Quality Sizes">
      {(instance, config) => (
        <QualitySizesPage
          instance={instance}
          data={mapped(config, ({ configuration, qualitySizes }) => ({
            byDefault: configuration.defaultQualitySizes
              ? sizesInUse(configuration.defaultQualitySizes, qualitySizes)
              : undefined,
          }))}
        />
      )}
    </InstanceConfigPage>
  )
}

export function MediaManagementRoute() {
  const { name } = mediaApi.useParams()
  return (
    <InstanceConfigPage name={name} title="Media Management">
      {(instance, config) => (
        <MediaManagementPage
          instance={instance}
          data={mapped(config, ({ configuration }) =>
            mediaManagementView(configuration.mediaManagement)
          )}
        />
      )}
    </InstanceConfigPage>
  )
}
