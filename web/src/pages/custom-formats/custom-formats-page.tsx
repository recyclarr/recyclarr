import { useId, type ReactNode } from "react"
import { Plus } from "lucide-react"
import { toast } from "sonner"

import { ConfigForm } from "@/components/config-form"
import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { CountLine } from "@/components/count-line"
import { ErrorMark } from "@/components/error-mark"
import { ListRowButton, RowList } from "@/components/list-row"
import { PickerSheet, type Picked } from "@/components/picker-sheet"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  useConfigForm,
  type ConfigFormState,
  type SaveProblem,
} from "@/hooks/use-config-form"
import { usePanel } from "@/hooks/use-panel"
import { counted, splitGuideName, type GuideGroup } from "@/lib/guide-config"
import { SERVICE_NAMES } from "@/lib/instance-display"

import {
  addedGroup,
  formatField,
  groupField,
  lossWarning,
  replaced,
  type CustomFormatsConfig,
  type CustomFormatsView,
  type GroupUse,
} from "./custom-formats-model"
import { FormatPanel, GroupPanel, ProfileFormatsPanel } from "./usage-panels"

const TITLE = "Custom Formats"

type Panel =
  | { kind: "format"; id: string }
  | { kind: "group"; id: string }
  | { kind: "profile"; id: string }

type Adding = "formats" | "groups"

type Form = ConfigFormState<CustomFormatsConfig>

/** A heading, its Add button, and its rows, or "None" without rows. */
function Section(props: {
  title: string
  addLabel?: string
  onAdd?: () => void
  empty: boolean
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-4">
        <h2 className="min-w-0 flex-1 font-heading text-lg font-semibold">
          {props.title}
        </h2>
        {props.onAdd && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={props.addLabel}
            onClick={props.onAdd}
          >
            <Plus /> Add
          </Button>
        )}
      </div>
      {props.empty ? (
        <p className="text-sm text-muted-foreground">None</p>
      ) : (
        <RowList label={props.title}>{props.children}</RowList>
      )}
    </section>
  )
}

/** Where a group stands: off, or what it includes and how many profiles use it. */
function groupCounts(group: GuideGroup, use: GroupUse) {
  if (use.profiles.length === 0) return [{ text: "Off" }]
  const included = group.members.filter(
    (m) => m.required || use.included.includes(m.id)
  ).length
  return [
    ...(group.onByDefault ? [{ text: "On by default" }] : []),
    { text: `${included} of ${group.members.length} included` },
    { text: counted(use.profiles.length, "profile") },
  ]
}

function NothingYet(props: { onAdd?: (adding: Adding) => void }) {
  const { onAdd } = props
  return (
    <Card>
      <CardHeader>
        <CardTitle>No custom formats yet</CardTitle>
        <CardDescription>Guide profiles bring their own.</CardDescription>
      </CardHeader>
      {onAdd && (
        <CardFooter className="flex-wrap gap-2">
          <Button type="button" onClick={() => onAdd("groups")}>
            <Plus /> Add groups
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onAdd("formats")}
          >
            <Plus /> Add custom formats
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

/** The three sections, one for each way a custom format gets into the instance. */
function Sources(props: {
  view: CustomFormatsView
  form: Form
  onOpen: (panel: Panel) => void
  onAdd?: (adding: Adding) => void
}) {
  const { view, form, onOpen, onAdd } = props
  const { formats, groups } = form.value
  const { customFormats, groups: guideGroups } = view.guide
  if (formats.length + groups.length + view.byProfile.length === 0) {
    return <NothingYet onAdd={onAdd} />
  }
  return (
    <>
      <Section
        title="Added individually"
        addLabel="Add custom formats"
        onAdd={onAdd && (() => onAdd("formats"))}
        empty={formats.length === 0}
      >
        {formats.map(({ id, profiles }) => {
          const errors = form.errorCount(formatField(id))
          return (
            <li key={id}>
              <ListRowButton
                name={customFormats.find((f) => f.id === id)?.name ?? id}
                status={<ErrorMark count={errors} />}
                line={
                  profiles.length > 0
                    ? counted(profiles.length, "profile")
                    : "Unused"
                }
                data-invalid={errors > 0}
                onClick={() => onOpen({ kind: "format", id })}
              />
            </li>
          )
        })}
      </Section>
      <Section
        title="By group"
        addLabel="Add groups"
        onAdd={onAdd && (() => onAdd("groups"))}
        empty={groups.length === 0}
      >
        {groups.map((use) => {
          const group = guideGroups.find((g) => g.id === use.id)
          const errors = form.errorCount(groupField(use.id))
          return (
            group && (
              <li key={use.id}>
                <ListRowButton
                  name={group.name}
                  status={<ErrorMark count={errors} />}
                  line={<CountLine counts={groupCounts(group, use)} />}
                  data-invalid={errors > 0}
                  onClick={() => onOpen({ kind: "group", id: use.id })}
                />
              </li>
            )
          )
        })}
      </Section>
      <Section title="By profile" empty={view.byProfile.length === 0}>
        {view.byProfile.map(({ profile, customFormats: names }) => (
          <li key={profile.id}>
            <ListRowButton
              name={profile.name}
              line={counted(names.length, "custom format")}
              onClick={() => onOpen({ kind: "profile", id: profile.id })}
            />
          </li>
        ))}
      </Section>
    </>
  )
}

function DeleteOld(props: { form: Form; service: string; readOnly: boolean }) {
  const { form, readOnly } = props
  const id = useId()
  const label = "Delete old custom formats"
  return (
    <div className="flex flex-col gap-2 text-sm">
      {readOnly ? (
        <p>
          <span className="font-medium">{label}</span>:{" "}
          {form.value.deleteOld ? "Yes" : "No"}
        </p>
      ) : (
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            checked={form.value.deleteOld}
            onCheckedChange={(checked) =>
              form.change(
                { ...form.value, deleteOld: checked === true },
                "deleteOld"
              )
            }
            aria-describedby={`${id}-hint`}
          />
          <Label htmlFor={id}>{label}</Label>
        </div>
      )}
      <p id={`${id}-hint`} className="text-muted-foreground">
        Deletes the ones Recyclarr added to {props.service} but no longer syncs.
      </p>
    </div>
  )
}

/** The side panel of the row the user opened. */
function OpenedPanel(props: {
  view: CustomFormatsView
  form: Form
  readOnly: boolean
  panel: ReturnType<typeof usePanel<Panel>>
}) {
  const { view, form, readOnly, panel } = props
  const { target, open, onOpenChange, close } = panel
  const config = form.value
  if (!target) return null

  if (target.kind === "profile") {
    const source = view.byProfile.find((p) => p.profile.id === target.id)
    return (
      source && (
        <ProfileFormatsPanel
          open={open}
          onOpenChange={onOpenChange}
          name={source.profile.name}
          customFormats={source.customFormats}
        />
      )
    )
  }

  const { id } = target
  const field = target.kind === "format" ? formatField(id) : groupField(id)
  const update = (next: Partial<CustomFormatsConfig>) => {
    form.change({ ...config, ...next }, field)
    close()
  }
  const shared = {
    open,
    onOpenChange,
    readOnly,
    profiles: view.profiles,
    lossOf: (profileId: string) =>
      lossWarning(view.customizations, id, profileId),
    error: form.errorOf(field),
  }

  if (target.kind === "format") {
    return (
      <FormatPanel
        {...shared}
        name={view.guide.customFormats.find((f) => f.id === id)?.name ?? id}
        // A removed one stays shown while its panel closes
        use={config.formats.find((f) => f.id === id) ?? { id, profiles: [] }}
        onDone={(use) => update({ formats: replaced(config.formats, use) })}
        onRemove={() =>
          update({ formats: config.formats.filter((f) => f.id !== id) })
        }
      />
    )
  }
  const group = view.guide.groups.find((g) => g.id === id)
  return (
    group && (
      <GroupPanel
        {...shared}
        group={group}
        use={
          config.groups.find((g) => g.id === id) ?? {
            id,
            profiles: [],
            included: [],
          }
        }
        onDone={(use) => update({ groups: replaced(config.groups, use) })}
        onRemove={() =>
          update({ groups: config.groups.filter((g) => g.id !== id) })
        }
      />
    )
  )
}

/** Custom formats to add; one that a group or profile already brings says so. */
function formatItems(view: CustomFormatsView, config: CustomFormatsConfig) {
  const inGroups = new Set(
    config.groups
      .filter((g) => g.profiles.length > 0)
      .flatMap((g) => g.included)
  )
  const inProfiles = new Set(view.byProfile.flatMap((p) => p.customFormats))
  const noteFor = (id: string, name: string) => {
    if (inGroups.has(id)) return "In a group"
    return inProfiles.has(name) ? "In a profile" : undefined
  }
  return view.guide.customFormats.map((f) => ({
    ...f,
    added: config.formats.some((c) => c.id === f.id),
    note: noteFor(f.id, f.name),
  }))
}

function Pickers(props: {
  view: CustomFormatsView
  form: Form
  picker: ReturnType<typeof usePanel<Adding>>
}) {
  const { view, form, picker } = props
  const config = form.value

  function addGroups(picked: Picked[]) {
    const groups = picked.flatMap(({ id, profiles }) => {
      const group = view.guide.groups.find((g) => g.id === id)
      return group ? [addedGroup(group, profiles)] : []
    })
    form.change({ ...config, groups: [...config.groups, ...groups] })
  }

  return (
    <>
      <PickerSheet
        open={picker.open && picker.target === "formats"}
        onOpenChange={picker.onOpenChange}
        noun="custom formats"
        items={{ state: "ready", items: formatItems(view, config) }}
        useIn={{ profiles: view.profiles }}
        onAdd={(picked) =>
          form.change({ ...config, formats: [...config.formats, ...picked] })
        }
      />
      <PickerSheet
        open={picker.open && picker.target === "groups"}
        onOpenChange={picker.onOpenChange}
        noun="groups"
        items={{
          state: "ready",
          items: view.guide.groups.map((g) => ({
            id: g.id,
            ...splitGuideName(g.name),
            added: config.groups.some((c) => c.id === g.id),
          })),
        }}
        useIn={{
          profiles: view.profiles,
          suggested: (id) =>
            view.guide.groups.find((g) => g.id === id)?.suggestedProfiles ?? [],
        }}
        onAdd={addGroups}
      />
    </>
  )
}

function Editor(props: {
  instance: ConfigInstance
  view: CustomFormatsView
  onSave: (config: CustomFormatsConfig) => Promise<SaveProblem[]>
}) {
  const { instance, view } = props
  const readOnly = instance.file !== undefined
  const form = useConfigForm({
    saved: view.config,
    onSave: props.onSave,
    onSaved: () => toast.success(`${instance.name}: ${TITLE} saved`),
  })
  const panel = usePanel<Panel>()
  const picker = usePanel<Adding>()

  const content = (
    <>
      <Sources
        view={view}
        form={form}
        onOpen={panel.show}
        onAdd={readOnly ? undefined : picker.show}
      />
      <DeleteOld
        form={form}
        service={SERVICE_NAMES[instance.service]}
        readOnly={readOnly}
      />
    </>
  )
  return (
    <>
      {readOnly ? (
        <div className="flex flex-col gap-8">{content}</div>
      ) : (
        <ConfigForm title={TITLE} form={form}>
          {content}
        </ConfigForm>
      )}
      <OpenedPanel
        key={panel.key}
        view={view}
        form={form}
        readOnly={readOnly}
        panel={panel}
      />
      {!readOnly && <Pickers view={view} form={form} picker={picker} />}
    </>
  )
}

/**
 * Which custom formats an instance has, where each comes from, and which profiles use it: added
 * individually, by group, or by a guide profile, with one section for each. Opening a row edits
 * it in a side panel. A custom format that comes in more than one way shows in each section. How
 * a profile scores a custom format is set on the profile's own page, never here.
 */
export function CustomFormatsPage(props: {
  instance: ConfigInstance
  data: ConfigData<CustomFormatsView>
  onSave: (config: CustomFormatsConfig) => Promise<SaveProblem[]>
}) {
  return (
    <ConfigPage title={TITLE} instance={props.instance} data={props.data}>
      {(view) => (
        <Editor instance={props.instance} view={view} onSave={props.onSave} />
      )}
    </ConfigPage>
  )
}
