import { useId, useState, type ReactNode } from "react"
import { Plus } from "lucide-react"

import { cn } from "cn"

import { DeleteDialog } from "@/components/delete-dialog"
import { PickerSheet } from "@/components/picker-sheet"
import { RemoveButton } from "@/components/remove-button"
import { DefaultValue, ResetToDefault } from "@/components/reset-to-default"
import { RowCard } from "@/components/row-card"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { NumberInput } from "@/components/ui/number-input"
import { Textarea } from "@/components/ui/textarea"
import { counted, toggled } from "@/lib/guide-config"

import {
  DEFAULT_SCORE_SET,
  EXCEPT_FIELD,
  formatField,
  groupField,
  groupsWith,
  guideChoice,
  guideScore,
  PATTERNS_FIELD,
  scoreField,
  withGroups,
  without,
  type GroupChoice,
  type ProfileFormat,
  type ProfileGroup,
} from "./profile-model"
import {
  ChoiceSetting,
  NumberSetting,
  SettingField,
  update,
  type ProfileEditor,
} from "./setting-fields"

type PartProps = { editor: ProfileEditor }

/** What the user is adding to the profile. */
export type Adding = "formats" | "groups"

const NO_SCORE = "None"

function setIncluded(
  editor: ProfileEditor,
  group: ProfileGroup,
  included: string[]
) {
  const { groups } = editor.form.value
  update(
    editor,
    { groups: groups.map((g) => (g.id === group.id ? { ...g, included } : g)) },
    groupField(group.id)
  )
}

/** Whether the profile's choice in a group differs from the guide's. */
const isCustomized = (group: ProfileGroup, { included }: GroupChoice) =>
  guideChoice(group).join() !== included.join()

/** What removing a group or custom format loses, or undefined when it can simply come back. */
function lossOf({ view, form }: ProfileEditor, id: string) {
  const config = form.value
  const scores =
    Object.keys(config.scores).length -
    Object.keys(without(view, config, id).scores).length
  const group = view.groups.find((g) => g.id === id)
  const choice = config.groups.find((g) => g.id === id)
  const parts = [
    ...(scores > 0 ? [counted(scores, "custom score")] : []),
    ...(group && choice && isCustomized(group, choice)
      ? ["your choices in it"]
      : []),
  ]
  return parts.length > 0 ? parts.join(" and ") : undefined
}

/** The guide's score as text; some custom formats have none. */
const guideScoreText = ({ view, form }: ProfileEditor, format: ProfileFormat) =>
  String(guideScore(view, form.value, format) ?? NO_SCORE)

/** The guide's score, where the user set another one. */
function DefaultScore(props: PartProps & { format: ProfileFormat }) {
  const { editor, format } = props
  if (editor.readOnly || !(format.id in editor.form.value.scores)) return null
  return (
    <DefaultValue
      value={guideScoreText(editor, format)}
      className="mr-1 ml-auto text-right"
    />
  )
}

/** The score field of a custom format. Emptying it returns to the guide's score. */
function ScoreField(props: PartProps & { format: ProfileFormat }) {
  const { editor, format } = props
  const { view, form, readOnly } = editor
  const { scores } = form.value
  const id = useId()
  const field = scoreField(format.id)
  const error = form.errorOf(field)
  const guide = guideScore(view, form.value, format)
  const own = scores[format.id] as string | undefined
  const text = own ?? (guide === undefined ? "" : String(guide))

  function change(next?: string) {
    const changed = { ...scores }
    if (next === undefined || next === String(guide)) delete changed[format.id]
    else changed[format.id] = next
    update(editor, { scores: changed }, field)
  }

  if (readOnly) {
    return (
      <span className="py-1.5 text-right tabular-nums">{text || NO_SCORE}</span>
    )
  }
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <span className="flex items-center gap-1">
        <NumberInput
          className="w-24 text-right tabular-nums"
          aria-label={`${format.name} score`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error && id}
          placeholder={NO_SCORE}
          value={text}
          onChange={change}
          onBlur={() => {
            if (own?.trim() === "") change()
          }}
        />
        <ResetToDefault
          hidden={own === undefined}
          subject={`${format.name} score`}
          value={guideScoreText(editor, format)}
          onReset={() => change()}
        />
      </span>
      {error && (
        <span id={id} className="text-sm text-destructive">
          {error}
        </span>
      )}
    </span>
  )
}

const ROW = "flex min-h-10 items-start gap-1 py-1"
/** The part of a row before its score: the name, then what is worth knowing about it. */
const NAME = "flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 py-1.5"

/**
 * The space of a `RemoveButton` in a row without one, so all scores line up. A narrow screen gives
 * that space to the name.
 */
const NoRemove = () => (
  <span className="hidden size-8 shrink-0 sm:block any-pointer-coarse:size-11" />
)

/** The problem the server found with an item that the profile uses. */
function ItemError(props: { id: string; error?: string }) {
  if (!props.error) return null
  return (
    <p id={props.id} className="pb-2 text-destructive">
      {props.error}
    </p>
  )
}

/** A custom format that comes in by itself; without `onRemove`, the guide profile brings it. */
function SingleRow(
  props: PartProps & { format: ProfileFormat; onRemove?: () => void }
) {
  const { editor, format, onRemove } = props
  const id = useId()
  const error = editor.form.errorOf(formatField(format.id))
  return (
    <li>
      <div className={ROW}>
        <span className={NAME}>
          <span className="leading-snug wrap-anywhere">{format.name}</span>
          <DefaultScore editor={editor} format={format} />
        </span>
        <ScoreField editor={editor} format={format} />
        {onRemove && (
          <RemoveButton
            label={`Remove ${format.name}`}
            onClick={onRemove}
            aria-invalid={error ? true : undefined}
            aria-describedby={error && id}
          />
        )}
        {!onRemove && !editor.readOnly && <NoRemove />}
      </div>
      <ItemError id={id} error={error} />
    </li>
  )
}

/** What a group's custom format says beside its name: that it is locked, or not as in the guide. */
function memberNote(member: ProfileGroup["formats"][number], on: boolean) {
  if (member.required) return "Required"
  if (member.onByDefault === on) return undefined
  return <DefaultValue value={member.onByDefault ? "on" : "off"} />
}

/** One custom format of a group, with a checkbox and, while it is on, its score. */
function MemberRow(
  props: PartProps & {
    member: ProfileGroup["formats"][number]
    on: boolean
    onToggle: (on: boolean) => void
  }
) {
  const { editor, member, on } = props
  const id = useId()
  const note = memberNote(member, on)
  return (
    <li className={ROW}>
      {!editor.readOnly && (
        <Checkbox
          id={id}
          className="mt-2 mr-1"
          checked={on}
          disabled={member.required}
          onCheckedChange={(checked) => props.onToggle(checked === true)}
          aria-describedby={note ? `${id}-note` : undefined}
        />
      )}
      <span className={NAME}>
        <Label
          {...(!editor.readOnly && { htmlFor: id })}
          className={cn(
            "leading-snug font-normal wrap-anywhere",
            !on && "text-muted-foreground"
          )}
        >
          {member.name}
        </Label>
        {note && (
          <span id={`${id}-note`} className="text-xs text-muted-foreground">
            {note}
          </span>
        )}
        {on && <DefaultScore editor={editor} format={member} />}
      </span>
      {on && <ScoreField editor={editor} format={member} />}
      {on && !editor.readOnly && <NoRemove />}
      {!on && editor.readOnly && (
        <span className="py-1.5 text-muted-foreground">Off</span>
      )}
    </li>
  )
}

/** A group the profile uses, with all its custom formats. */
function Group(
  props: PartProps & {
    group: ProfileGroup
    choice: GroupChoice
    onRemove: () => void
  }
) {
  const { editor, group, choice } = props
  const { readOnly } = editor
  const id = useId()
  const error = editor.form.errorOf(groupField(group.id))
  const isOn = (member: ProfileGroup["formats"][number]) =>
    member.required || choice.included.includes(member.id)
  return (
    <RowCard
      label={group.name}
      title={group.name}
      reset={
        !readOnly && (
          <ResetToDefault
            hidden={!isCustomized(group, choice)}
            subject={group.name}
            onReset={() => setIncluded(editor, group, guideChoice(group))}
          />
        )
      }
      action={
        !readOnly && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="any-pointer-coarse:h-11"
            aria-label={`Remove ${group.name}`}
            onClick={props.onRemove}
            aria-invalid={error ? true : undefined}
            aria-describedby={error && id}
          >
            Remove
          </Button>
        )
      }
      error={<ItemError id={id} error={error} />}
    >
      {group.formats
        // The file cannot change here, so what it leaves out as the guide does is no news
        .filter((m) => !readOnly || isOn(m) || m.onByDefault)
        .map((member) => (
          <MemberRow
            key={member.id}
            editor={editor}
            member={member}
            on={isOn(member)}
            onToggle={(on) =>
              setIncluded(
                editor,
                group,
                toggled(group.formats, choice.included, member.id, on)
              )
            }
          />
        ))}
    </RowCard>
  )
}

/** One way custom formats get into the profile, with an Add button where the user decides. */
function Section(props: {
  title: string
  addLabel?: string
  onAdd?: () => void
  empty: boolean
  children: ReactNode
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex max-w-lg flex-col gap-2 text-sm"
    >
      <div className="flex min-h-8 items-center gap-4">
        <h3
          id={id}
          className="min-w-0 flex-1 font-heading text-base font-semibold"
        >
          {props.title}
        </h3>
        {props.onAdd && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="any-pointer-coarse:h-11"
            aria-label={props.addLabel}
            onClick={props.onAdd}
          >
            <Plus /> Add
          </Button>
        )}
      </div>
      {props.empty ? (
        <p className="text-muted-foreground">None</p>
      ) : (
        props.children
      )}
    </section>
  )
}

/** What a custom format's row in the panel says when the profile already gets it another way. */
function otherWay({ view, form }: ProfileEditor, id: string) {
  const groups = groupsWith(view, form.value, id)
  if (groups.length > 0) return `In ${groups.join(", ")}`
  return view.guideFormats.some((f) => f.id === id)
    ? "From the guide profile"
    : undefined
}

/** The panels that add groups and custom formats to this profile. */
export function FormatPickers(
  props: PartProps & {
    adding?: Adding
    onAddingChange: (adding?: Adding) => void
  }
) {
  const { editor, adding, onAddingChange } = props
  const { view, form } = editor
  const { formats, groups } = form.value
  const onOpenChange = (open: boolean) => {
    if (!open) onAddingChange()
  }
  // Suggested means that the guide lists this profile for the group
  const suggestedFirst = [...view.groups].sort(
    (a, b) => Number(b.suggested ?? false) - Number(a.suggested ?? false)
  )
  return (
    <>
      <PickerSheet
        open={adding === "formats"}
        onOpenChange={onOpenChange}
        noun="custom formats"
        instanceFirst
        items={{
          state: "ready",
          items: view.formats.map((f) => ({
            ...f,
            added: formats.includes(f.id),
            // What the user just added is in the instance too
            inInstance: f.inInstance === true || formats.includes(f.id),
            note: otherWay(editor, f.id),
          })),
        }}
        onAdd={(picked) =>
          update(editor, {
            formats: view.formats
              .map((f) => f.id)
              .filter((id) => formats.includes(id) || picked.includes(id)),
          })
        }
      />
      <PickerSheet
        open={adding === "groups"}
        onOpenChange={onOpenChange}
        noun="groups"
        instanceFirst
        items={{
          state: "ready",
          items: suggestedFirst.map((g) => {
            const added = groups.some((c) => c.id === g.id)
            return {
              id: g.id,
              name: g.name,
              added,
              inInstance: g.inInstance === true || added,
              note: g.suggested ? "Suggested by guide" : undefined,
            }
          }),
        }}
        onAdd={(picked) => form.change(withGroups(view, form.value, picked))}
      />
    </>
  )
}

/** A list with one entry per line. */
function LinesSetting(props: {
  editor: ProfileEditor
  setting: "resetExcept" | "resetExceptPatterns"
  field: string
  label: string
}) {
  const { editor, setting, field } = props
  const { form, readOnly } = editor
  const text = form.value[setting]
  return (
    <SettingField
      label={props.label}
      hint="One per line."
      text={text || "None"}
      error={form.errorOf(field)}
    >
      {readOnly
        ? undefined
        : (control) => (
            <Textarea
              {...control}
              value={text}
              onChange={(e) =>
                update(editor, { [setting]: e.target.value }, field)
              }
            />
          )}
    </SettingField>
  )
}

/** Scores that Recyclarr does not set, such as those of custom formats the user made by hand. */
function ResetOthers({ editor }: PartProps) {
  const { form, service, readOnly } = editor
  const { resetOthers } = form.value
  const id = useId()
  const label = "Reset other scores"
  return (
    <>
      {readOnly ? (
        <SettingField label={label} text={resetOthers ? "Yes" : "No"} />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <div className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={resetOthers}
              onCheckedChange={(checked) =>
                update(editor, { resetOthers: checked === true })
              }
              aria-describedby={`${id}-hint`}
            />
            <Label htmlFor={id}>{label}</Label>
          </div>
          <p id={`${id}-hint`} className="text-muted-foreground">
            Sets the scores in {service} that this page does not list to 0.
          </p>
        </div>
      )}
      {resetOthers && (
        <>
          <LinesSetting
            editor={editor}
            setting="resetExcept"
            field={EXCEPT_FIELD}
            label="Except these names"
          />
          <LinesSetting
            editor={editor}
            setting="resetExceptPatterns"
            field={PATTERNS_FIELD}
            label="Except these patterns (regex)"
          />
        </>
      )}
    </>
  )
}

type Removing = {
  kind: "custom format" | "group"
  id: string
  name: string
  loss: string
}

/**
 * Which custom formats the profile uses and how it scores them: the settings that affect every
 * score, then each custom format under the way it gets into the profile. Every choice here is for
 * this profile only. `onAdd` opens one of the `FormatPickers`, which render outside the form.
 */
export function FormatsPart(
  props: PartProps & { onAdd: (adding: Adding) => void }
) {
  const { editor } = props
  const { view, form, readOnly } = editor
  const config = form.value
  const [removing, setRemoving] = useState<Removing>()
  const [confirming, setConfirming] = useState(false)

  const singles = view.formats.filter((f) => config.formats.includes(f.id))
  const adding = (what: Adding) =>
    readOnly ? undefined : () => props.onAdd(what)

  const remove = (id: string) =>
    form.change(without(view, config, id), formatField(id), groupField(id))

  /** Asks first when the user would lose something. */
  function askToRemove(
    kind: Removing["kind"],
    { id, name }: { id: string; name: string }
  ) {
    const loss = lossOf(editor, id)
    if (!loss) {
      remove(id)
      return
    }
    setRemoving({ kind, id, name, loss })
    setConfirming(true)
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <NumberSetting
          editor={editor}
          setting="minScore"
          label="Minimum score"
        />
        <ChoiceSetting
          editor={editor}
          field="formats:scoreSet"
          label="Score set"
          fallback={DEFAULT_SCORE_SET}
          choices={view.scoreSets.map((set) => ({
            value: set,
            // Not "Default", which names the guide's value beside a changed setting
            name: set === DEFAULT_SCORE_SET ? "Standard" : set,
          }))}
          own={form.value.scoreSet}
          guide={view.guide && (view.guide.scoreSet ?? DEFAULT_SCORE_SET)}
          onChange={(scoreSet) => update(editor, { scoreSet })}
        />
        <ResetOthers editor={editor} />
      </div>
      <Section
        title="Added individually"
        addLabel="Add custom formats"
        onAdd={adding("formats")}
        empty={singles.length === 0}
      >
        <RowCard label="Added individually">
          {singles.map((format) => (
            <SingleRow
              key={format.id}
              editor={editor}
              format={format}
              onRemove={
                readOnly
                  ? undefined
                  : () => askToRemove("custom format", format)
              }
            />
          ))}
        </RowCard>
      </Section>
      <Section
        title="By group"
        addLabel="Add groups"
        onAdd={adding("groups")}
        empty={config.groups.length === 0}
      >
        <div className="flex flex-col gap-4">
          {view.groups.map((group) => {
            const choice = config.groups.find((c) => c.id === group.id)
            return (
              choice && (
                <Group
                  key={group.id}
                  editor={editor}
                  group={group}
                  choice={choice}
                  onRemove={() => askToRemove("group", group)}
                />
              )
            )
          })}
        </div>
      </Section>
      {view.guide && (
        <Section
          title="From the guide profile"
          empty={view.guideFormats.length === 0}
        >
          <RowCard label="From the guide profile">
            {view.guideFormats.map((format) => (
              <SingleRow key={format.id} editor={editor} format={format} />
            ))}
          </RowCard>
        </Section>
      )}
      {removing && (
        <DeleteDialog
          action="Remove"
          kind={removing.kind}
          name={removing.name}
          result={`will be removed from this profile, with ${removing.loss}.`}
          open={confirming}
          onOpenChange={setConfirming}
          remove={() => Promise.resolve(remove(removing.id))}
          onDeleted={() => setConfirming(false)}
        />
      )}
    </div>
  )
}
