import { useState } from "react"
import { Plus } from "lucide-react"

import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { CountLine } from "@/components/count-line"
import { ListRowLink, RowList } from "@/components/list-row"
import { PickerSheet, type PickerItem } from "@/components/picker-sheet"
import { SkipBadge } from "@/components/skip-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { configChangedToast } from "@/lib/config-toast"
import { counted } from "@/lib/guide-config"

const TITLE = "Quality Profiles"

/** One profile in the list; `href` is its own page. */
export type ProfileRow = {
  id: string
  name: string
  href: string
  fromGuide: boolean
  customFormats: number
  /** Why syncs skip it, as a `SkipBadge` takes it. */
  skipReason?: string
}

export type QualityProfilesView = {
  profiles: ProfileRow[]
  /** The guide's profiles; `inInstance` marks the ones the instance has at least once. */
  guide: PickerItem[]
}

type Actions = {
  /**
   * Adds guide profiles and stores them at once. One that the instance already has is added again,
   * with the guide's settings and a name that is still free, such as "HD Bluray + WEB (2)". Throws an
   * `Error` with a plain sentence.
   */
  onAdd: (ids: string[]) => Promise<void>
  /** Opens the page of a new user-defined profile. */
  onCreate: () => void
}

function NoProfiles(props: { onAdd?: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No quality profiles yet</CardTitle>
        {props.onAdd && (
          <CardDescription>Add one from the guide to start.</CardDescription>
        )}
      </CardHeader>
      {props.onAdd && (
        <CardFooter>
          <Button onClick={props.onAdd}>
            <Plus /> Add profiles
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

function Row({ profile }: { profile: ProfileRow }) {
  return (
    <li>
      <ListRowLink
        to={profile.href}
        name={profile.name}
        status={<SkipBadge reason={profile.skipReason} />}
        line={
          <CountLine
            counts={[
              { text: profile.fromGuide ? "Guide-backed" : "User-defined" },
              { text: counted(profile.customFormats, "custom format") },
            ]}
          />
        }
      />
    </li>
  )
}

/**
 * The quality profiles of an instance. Each row opens the profile's own page, which also deletes
 * it. Adding takes effect at once, so the page has no Save. An instance without profiles opens the
 * picker, since a guide profile is all a first sync needs.
 */
export function QualityProfilesPage(
  props: Actions & {
    instance: ConfigInstance
    data: ConfigData<QualityProfilesView>
  }
) {
  const { instance, data } = props
  const { readOnly } = instance
  // Until the user opens or closes the picker, it is open for an instance without profiles
  const [picking, setPicking] = useState<boolean>()

  return (
    <ConfigPage
      title={TITLE}
      instance={instance}
      data={data}
      actions={
        !readOnly && (
          <Button onClick={() => setPicking(true)}>
            <Plus /> Add profiles
          </Button>
        )
      }
    >
      {({ profiles, guide }) => (
        <>
          {profiles.length === 0 ? (
            <NoProfiles onAdd={readOnly ? undefined : () => setPicking(true)} />
          ) : (
            <RowList label={TITLE}>
              {profiles.map((profile) => (
                <Row key={profile.id} profile={profile} />
              ))}
            </RowList>
          )}
          {!readOnly && (
            <PickerSheet
              open={picking ?? profiles.length === 0}
              onOpenChange={setPicking}
              noun="profiles"
              items={{
                state: "ready",
                // Not `added`: the same guide profile can be there more than once
                items: guide.map((g) => ({
                  ...g,
                  note: g.inInstance ? "Already added" : g.note,
                })),
              }}
              other={
                <Button
                  type="button"
                  variant="outline"
                  className="self-start"
                  onClick={props.onCreate}
                >
                  <Plus /> Create user-defined profile
                </Button>
              }
              onAdd={async (picked) => {
                await props.onAdd(picked)
                configChangedToast(
                  instance,
                  `${counted(picked.length, "profile")} added`
                )
              }}
            />
          )}
        </>
      )}
    </ConfigPage>
  )
}
