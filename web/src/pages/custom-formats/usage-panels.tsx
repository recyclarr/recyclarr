import { useState, type ReactNode } from "react"

import { CheckList, type CheckItem } from "@/components/check-list"
import { SidePanel } from "@/components/side-panel"
import { Button } from "@/components/ui/button"
import {
  toggled,
  type GroupMember,
  type GuideGroup,
  type ProfileRef,
} from "@/lib/guide-config"

import type { FormatUse, GroupUse } from "./custom-formats-model"

type PanelProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** What a panel that edits where an item is used needs besides the item. */
type UsageProps = PanelProps & {
  profiles: ProfileRef[]
  /** What a profile loses when it stops using the item. */
  lossOf: (profileId: string) => string | undefined
  error?: string
  readOnly: boolean
}

function PanelError(props: { error?: string }) {
  if (!props.error) return null
  return <p className="text-sm text-destructive">{props.error}</p>
}

/** The buttons of an editing panel; `remove` is the item's own action on the left. */
function PanelButtons(props: {
  remove?: ReactNode
  onCancel: () => void
  onDone: () => void
}) {
  return (
    <div className="flex gap-2">
      {props.remove}
      <Button
        type="button"
        variant="outline"
        className="ml-auto"
        onClick={props.onCancel}
      >
        Cancel
      </Button>
      <Button type="button" onClick={props.onDone}>
        Done
      </Button>
    </div>
  )
}

function UsedBy(
  props: Pick<UsageProps, "profiles" | "lossOf" | "readOnly"> & {
    used: string[]
    onChange: (profiles: string[]) => void
  }
) {
  const { profiles, used } = props
  if (profiles.length === 0) {
    return <p className="text-sm text-muted-foreground">No profiles yet</p>
  }
  return (
    <CheckList
      heading="Used by"
      items={profiles.map(({ id, name }) => ({
        id,
        name,
        checked: used.includes(id),
        warning: used.includes(id) ? undefined : props.lossOf(id),
      }))}
      onChange={
        props.readOnly
          ? undefined
          : (id, on) => props.onChange(toggled(profiles, used, id, on))
      }
    />
  )
}

/** Edits which profiles use a custom format that the user added by itself. */
export function FormatPanel(
  props: UsageProps & {
    name: string
    use: FormatUse
    onDone: (use: FormatUse) => void
    onRemove: () => void
  }
) {
  const [profiles, setProfiles] = useState(props.use.profiles)
  return (
    <SidePanel
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.name}
      footer={
        !props.readOnly && (
          <PanelButtons
            remove={
              <Button
                type="button"
                variant="destructive"
                onClick={props.onRemove}
              >
                Remove
              </Button>
            }
            onCancel={() => props.onOpenChange(false)}
            onDone={() => props.onDone({ ...props.use, profiles })}
          />
        )
      }
    >
      <PanelError error={props.error} />
      <UsedBy {...props} used={profiles} onChange={setProfiles} />
    </SidePanel>
  )
}

const memberItem = (member: GroupMember, included: string[]): CheckItem => ({
  id: member.id,
  name: member.name,
  checked: member.required || included.includes(member.id),
  locked: member.required,
  note: member.required ? "Required" : undefined,
})

/**
 * Edits which custom formats a group includes and which profiles use it. A group that the guide
 * turns on by default can only be turned off; any other is removed, and needs a profile to stay.
 */
export function GroupPanel(
  props: UsageProps & {
    group: GuideGroup
    use: GroupUse
    onDone: (use: GroupUse) => void
    onRemove: () => void
  }
) {
  const { group, use, readOnly } = props
  const [included, setIncluded] = useState(use.included)
  const [profiles, setProfiles] = useState(use.profiles)
  const [needsProfile, setNeedsProfile] = useState(false)
  const isOn = use.profiles.length > 0

  function done() {
    if (!group.onByDefault && profiles.length === 0) {
      setNeedsProfile(true)
      return
    }
    props.onDone({ ...use, included, profiles })
  }

  const remove = group.onByDefault ? (
    isOn && (
      <Button
        type="button"
        variant="outline"
        onClick={() => props.onDone({ ...use, profiles: [] })}
      >
        Turn off
      </Button>
    )
  ) : (
    <Button type="button" variant="destructive" onClick={props.onRemove}>
      Remove
    </Button>
  )

  return (
    <SidePanel
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={group.name}
      footer={
        !readOnly && (
          <PanelButtons
            remove={remove}
            onCancel={() => props.onOpenChange(false)}
            onDone={done}
          />
        )
      }
    >
      <PanelError error={props.error} />
      <div className="grid gap-6 sm:grid-cols-2">
        <CheckList
          heading="Custom formats"
          items={group.members.map((m) => memberItem(m, included))}
          onChange={
            readOnly
              ? undefined
              : (id, on) =>
                  setIncluded(toggled(group.members, included, id, on))
          }
        />
        <div className="flex flex-col gap-1">
          <UsedBy
            {...props}
            used={profiles}
            onChange={(next) => {
              setProfiles(next)
              setNeedsProfile(false)
            }}
          />
          {needsProfile && (
            <p role="alert" className="text-sm text-destructive">
              Pick a profile, or remove the group
            </p>
          )}
        </div>
      </div>
    </SidePanel>
  )
}

/** The custom formats that a guide profile brings. The guide decides them, so it only lists. */
export function ProfileFormatsPanel(
  props: PanelProps & { name: string; customFormats: string[] }
) {
  return (
    <SidePanel
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.name}
      description="The guide decides these. Change their scores in the profile."
    >
      <ul
        aria-label="Custom formats"
        className="flex flex-col divide-y text-sm"
      >
        {props.customFormats.map((name) => (
          <li key={name} className="py-2 wrap-anywhere">
            {name}
          </li>
        ))}
      </ul>
    </SidePanel>
  )
}
