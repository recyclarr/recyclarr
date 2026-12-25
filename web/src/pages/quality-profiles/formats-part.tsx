import { useId, useState, type ReactNode } from "react"
import { Plus } from "lucide-react"

import { cn } from "cn"

import { DeleteDialog } from "@/components/delete-dialog"
import { PickerSheet } from "@/components/picker-sheet"
import { RemoveButton } from "@/components/remove-button"
import { DefaultValue, ResetToDefault } from "@/components/reset-to-default"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { NumberInput } from "@/components/ui/number-input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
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

/** Whether a group's custom format is on, and so has a score. */
const isOn = (member: ProfileGroup["formats"][number], included: string[]) =>
  member.required || included.includes(member.id)

/** Whether anything the group's table shows differs from the guide. */
const isChanged = (
  { form }: ProfileEditor,
  group: ProfileGroup,
  choice: GroupChoice
) =>
  isCustomized(group, choice) ||
  group.formats.some(
    (m) => isOn(m, choice.included) && m.id in form.value.scores
  )

/**
 * Gives a group its guide choices and scores again. A custom format that is off before and after
 * keeps its score, since the group does not show it and another part of the profile may use it.
 */
function resetGroup(
  { form }: ProfileEditor,
  group: ProfileGroup,
  choice: GroupChoice
) {
  const { groups, scores } = form.value
  const included = guideChoice(group)
  const reset = group.formats
    .filter((m) => isOn(m, choice.included) || isOn(m, included))
    .map((m) => m.id)
  form.change(
    {
      ...form.value,
      groups: groups.map((g) => (g.id === group.id ? { ...g, included } : g)),
      scores: Object.fromEntries(
        Object.entries(scores).filter(([id]) => !reset.includes(id))
      ),
    },
    groupField(group.id),
    ...reset.map(scoreField)
  )
}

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
const changedScore = (editor: ProfileEditor, format: ProfileFormat) =>
  !editor.readOnly && format.id in editor.form.value.scores
    ? guideScoreText(editor, format)
    : undefined

const CELL = "px-0 py-1 align-top whitespace-normal first:pl-2.5 last:pr-1"
/** A cell of plain text, which sits level with the text of a score field in the same row. */
const TEXT_CELL = "pt-2.5 any-pointer-coarse:pt-4"
const HEAD =
  "h-auto px-0 py-1 align-middle text-xs text-muted-foreground first:pl-2.5 last:pr-1"

/**
 * One table of custom formats. The first heading is `title`, such as the group's name, and `action`
 * sits above the columns with the reset and remove icons. A narrow screen has no Default column;
 * its rows show the guide's value under the name.
 */
function FormatTable(props: {
  label: string
  title: ReactNode
  action?: ReactNode
  readOnly: boolean
  children: ReactNode
}) {
  return (
    <Card className="gap-0 bg-transparent pt-0 pb-1">
      <Table aria-label={props.label} className="table-fixed">
        <TableHeader>
          <TableRow className="h-10 border-0 bg-muted hover:bg-muted">
            <TableHead className={cn(HEAD, "whitespace-normal")}>
              {props.title}
            </TableHead>
            <TableHead
              className={cn(HEAD, "hidden w-16 text-right sm:table-cell")}
            >
              Default
            </TableHead>
            <TableHead
              className={cn(HEAD, "w-26 pr-2.5 text-right last:pr-2.5")}
            >
              Score
            </TableHead>
            {!props.readOnly && (
              <TableHead
                colSpan={2}
                className={cn(HEAD, "w-20 text-right any-pointer-coarse:w-24")}
              >
                {props.action ?? <span className="sr-only">Actions</span>}
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>{props.children}</TableBody>
      </Table>
    </Card>
  )
}

/** The cells after a custom format's name. Emptying the score returns to the guide's. */
function ScoreCells(
  props: PartProps & {
    format: ProfileFormat
    /** The guide's score, where the user changed it. */
    changedFrom?: string
    /** Whether the custom format is off, so it has no score. */
    off?: boolean
    remove?: ReactNode
  }
) {
  const { editor, format, off } = props
  const { readOnly } = editor
  return (
    <>
      <TableCell
        className={cn(
          CELL,
          TEXT_CELL,
          "hidden text-right text-muted-foreground tabular-nums sm:table-cell"
        )}
      >
        {props.changedFrom}
      </TableCell>
      {off ? (
        <TableCell
          colSpan={readOnly ? 1 : 3}
          className={cn(
            CELL,
            TEXT_CELL,
            "h-10 text-right text-muted-foreground last:pr-2.5 any-pointer-coarse:h-13"
          )}
        >
          {readOnly && "Off"}
        </TableCell>
      ) : (
        <ScoreField editor={editor} format={format} />
      )}
      {!off && !readOnly && (
        <TableCell className={cn(CELL, "text-right")}>{props.remove}</TableCell>
      )}
    </>
  )
}

/** The score of a custom format and its reset, each in its own cell. */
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
      <TableCell
        className={cn(CELL, TEXT_CELL, "text-right tabular-nums last:pr-2.5")}
      >
        {text || NO_SCORE}
      </TableCell>
    )
  }
  return (
    <>
      <TableCell className={cn(CELL, "pl-2")}>
        <NumberInput
          size="sm"
          className="text-right tabular-nums"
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
        {error && (
          <span id={id} className="text-sm text-destructive">
            {error}
          </span>
        )}
      </TableCell>
      <TableCell className={cn(CELL, "pl-1")}>
        <ResetToDefault
          hidden={own === undefined}
          subject={`${format.name} score`}
          value={guideScoreText(editor, format)}
          onReset={() => change()}
        />
      </TableCell>
    </>
  )
}

/** The first cell of a row: the name, then what is worth knowing about it. */
const NAME =
  "flex min-w-0 flex-wrap items-baseline gap-x-3 py-1.5 any-pointer-coarse:py-3"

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
  const changedFrom = changedScore(editor, format)
  return (
    <TableRow className="border-0 hover:bg-transparent">
      <TableCell className={CELL}>
        <span className={NAME}>
          <span className="leading-snug wrap-anywhere">{format.name}</span>
          {changedFrom && (
            <DefaultValue value={changedFrom} className="sm:hidden" />
          )}
        </span>
        <ItemError id={id} error={error} />
      </TableCell>
      <ScoreCells
        editor={editor}
        format={format}
        changedFrom={changedFrom}
        remove={
          onRemove && (
            <RemoveButton
              label={`Remove ${format.name}`}
              onClick={onRemove}
              aria-invalid={error ? true : undefined}
              aria-describedby={error && id}
            />
          )
        }
      />
    </TableRow>
  )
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
  const switched = !member.required && member.onByDefault !== on
  const changedFrom = on ? changedScore(editor, member) : undefined
  return (
    <TableRow className="border-0 hover:bg-transparent">
      <TableCell className={CELL}>
        <div className="flex items-start gap-2">
          {!editor.readOnly && (
            <Checkbox
              id={id}
              className="mt-2 any-pointer-coarse:mt-3.5"
              checked={on}
              disabled={member.required}
              onCheckedChange={(checked) => props.onToggle(checked === true)}
              aria-describedby={
                member.required || switched ? `${id}-note` : undefined
              }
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
            {member.required && (
              <span id={`${id}-note`} className="text-xs text-muted-foreground">
                Required
              </span>
            )}
            {switched && (
              <span id={`${id}-note`}>
                <DefaultValue value={member.onByDefault ? "on" : "off"} />
              </span>
            )}
            {changedFrom && (
              <DefaultValue value={changedFrom} className="sm:hidden" />
            )}
          </span>
        </div>
      </TableCell>
      <ScoreCells
        editor={editor}
        format={member}
        changedFrom={changedFrom}
        off={!on}
      />
    </TableRow>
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
  const { included } = choice
  return (
    <FormatTable
      label={group.name}
      readOnly={readOnly}
      title={
        <>
          <span className="flex min-h-(--control-sm) items-center gap-1">
            <h4 className="min-w-0 text-sm leading-snug font-semibold wrap-anywhere text-foreground">
              {group.name}
            </h4>
            {!readOnly && (
              <ResetToDefault
                hidden={!isChanged(editor, group, choice)}
                subject={group.name}
                onReset={() => resetGroup(editor, group, choice)}
              />
            )}
          </span>
          <ItemError id={id} error={error} />
        </>
      }
      action={
        !readOnly && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Remove ${group.name}`}
            onClick={props.onRemove}
            aria-invalid={error ? true : undefined}
            aria-describedby={error && id}
          >
            Remove
          </Button>
        )
      }
    >
      {group.formats
        // The file cannot change here, so what it leaves out as the guide does is no news
        .filter((m) => !readOnly || isOn(m, included) || m.onByDefault)
        .map((member) => (
          <MemberRow
            key={member.id}
            editor={editor}
            member={member}
            on={isOn(member, included)}
            onToggle={(on) =>
              setIncluded(
                editor,
                group,
                toggled(group.formats, included, member.id, on)
              )
            }
          />
        ))}
    </FormatTable>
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
      <div className="flex min-h-(--control-sm) items-center gap-4">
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
    ? "From the guide-backed profile"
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
  const formatItems = view.formats
    .map((f) => {
      const note = otherWay(editor, f.id)
      const added = formats.includes(f.id)
      // What this profile has, also since the last save, is in the instance too
      const inInstance = f.inInstance === true || added || note !== undefined
      return { ...f, added, inInstance, note }
    })
    // What this profile already gets another way comes after what is new to it
    .sort((a, b) => Number(!!a.note) - Number(!!b.note))
  return (
    <>
      <PickerSheet
        open={adding === "formats"}
        onOpenChange={onOpenChange}
        noun="custom formats"
        instanceFirst
        items={{ state: "ready", items: formatItems }}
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
        <FormatTable
          label="Added individually"
          title="Name"
          readOnly={readOnly}
        >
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
        </FormatTable>
      </Section>
      <Section
        title="By group"
        addLabel="Add groups"
        onAdd={adding("groups")}
        empty={config.groups.length === 0}
      >
        <div className="flex flex-col gap-8">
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
          title="From the guide-backed profile"
          empty={view.guideFormats.length === 0}
        >
          <FormatTable
            label="From the guide-backed profile"
            title="Name"
            readOnly={readOnly}
          >
            {view.guideFormats.map((format) => (
              <SingleRow key={format.id} editor={editor} format={format} />
            ))}
          </FormatTable>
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
