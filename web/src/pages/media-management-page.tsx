import type { ReactNode } from "react"

import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { SettingText } from "@/components/setting-text"
import { SETTING_NAMES } from "@/lib/setting-names"

/**
 * One setting as the page shows it; `setting` is the server's name for it. Without a `value`,
 * Recyclarr leaves it alone. A naming format has the guide's name as its value and its full
 * `pattern`, which is absent for a name that the guide does not have.
 */
export type ManagedSetting = {
  setting: string
  value?: string
  pattern?: string
  /** Why syncs skip it, as a `SkipBadge` takes it. */
  skipReason?: string
}

/** Every setting that the service has, also the ones that nothing sets. */
export type MediaManagementView = {
  naming: ManagedSetting[]
  fileManagement: ManagedSetting[]
}

function Section(props: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-lg font-semibold">{props.title}</h2>
      {props.children}
    </section>
  )
}

const settingRows = (settings: ManagedSetting[]) =>
  settings.map(({ setting, value, pattern, skipReason }) => (
    <SettingText
      key={setting}
      label={SETTING_NAMES[setting] ?? setting}
      value={value ?? "Not managed"}
      detail={pattern}
      skipReason={skipReason}
    />
  ))

/**
 * How an instance names and handles files, under the headings that Sonarr and Radarr use. The
 * page's data lists the settings, so the page is the same for both.
 */
export function MediaManagementPage(props: {
  instance: ConfigInstance
  data: ConfigData<MediaManagementView>
}) {
  return (
    <ConfigPage
      title="Media Management"
      instance={props.instance}
      data={props.data}
    >
      {({ naming, fileManagement }) => (
        <div className="flex flex-col gap-8">
          <Section title="Naming">{settingRows(naming)}</Section>
          <Section title="File Management">
            {settingRows(fileManagement)}
          </Section>
        </div>
      )}
    </ConfigPage>
  )
}
