import { useState } from "react"
import { Plus } from "lucide-react"
import { toast } from "sonner"

import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { CountLine } from "@/components/count-line"
import { DeleteDialog } from "@/components/delete-dialog"
import { ListRowLink, RowList } from "@/components/list-row"
import { PickerSheet, type PickerItem } from "@/components/picker-sheet"
import { RemoveButton } from "@/components/remove-button"
import { SkipBadge } from "@/components/skip-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { counted } from "@/lib/guide-config"
import { SERVICE_NAMES } from "@/lib/instance-display"

const TITLE = "Quality Profiles"

/** One profile in the list; `href` is its own page. */
export type ProfileRow = {
  id: string
  name: string
  href: string
  fromGuide: boolean
  customFormats: number
  /** How many scores the user set in it, which deleting it removes. */
  customScores: number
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
  /** Deletes a profile at once. Throws an `Error` with a plain sentence. */
  onDelete: (id: string) => Promise<void>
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

function Row(props: { profile: ProfileRow; onDelete?: () => void }) {
  const { profile, onDelete } = props
  return (
    <li className="flex items-center gap-1">
      <ListRowLink
        to={profile.href}
        className="min-w-0 flex-1"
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
      {onDelete && (
        <RemoveButton label={`Delete ${profile.name}`} onClick={onDelete} />
      )}
    </li>
  )
}

function DeleteProfile(props: {
  profile?: ProfileRow
  service: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDelete: (id: string) => Promise<void>
}) {
  const { profile, service, onOpenChange } = props
  if (!profile) return null
  const { name, customScores } = profile
  const scores =
    customScores > 0 ? `, with ${counted(customScores, "custom score")}` : ""
  return (
    <DeleteDialog
      kind="quality profile"
      name={name}
      result={`will be removed from your config${scores}. The profile stays in ${service}.`}
      open={props.open}
      onOpenChange={onOpenChange}
      remove={() => props.onDelete(profile.id)}
      onDeleted={() => {
        onOpenChange(false)
        toast.success(`${name}: deleted`)
      }}
    />
  )
}

/**
 * The quality profiles of an instance. Each row opens the profile's own page. Adding and deleting
 * take effect at once, so the page has no Save. An instance without profiles opens the picker,
 * since a guide profile is all a first sync needs.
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
  const [deleting, setDeleting] = useState<ProfileRow>()
  const [deleteOpen, setDeleteOpen] = useState(false)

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
                <Row
                  key={profile.id}
                  profile={profile}
                  onDelete={
                    readOnly
                      ? undefined
                      : () => {
                          setDeleting(profile)
                          setDeleteOpen(true)
                        }
                  }
                />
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
                toast.success(
                  `${instance.name}: ${counted(picked.length, "profile")} added`
                )
              }}
            />
          )}
          <DeleteProfile
            profile={deleting}
            service={SERVICE_NAMES[instance.service]}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            onDelete={props.onDelete}
          />
        </>
      )}
    </ConfigPage>
  )
}
