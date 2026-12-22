import { useId, type ReactNode } from "react"

import { cn } from "cn"

import { ResetToGuide } from "@/components/reset-to-guide"
import { STATUS_TONES } from "@/components/status-badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { lossText, toggled } from "@/lib/guide-config"

import {
  DEFAULT_SCORE_SET,
  EXCEPT_FIELD,
  guideScore,
  memberKey,
  PATTERNS_FIELD,
  scoreField,
  usesFormat,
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

const NO_SCORE = "None"

function setUsed(editor: ProfileEditor, id: string, on: boolean) {
  const { individualFormats, groups } = editor.view
  const { used } = editor.form.value
  update(editor, {
    used: toggled([...individualFormats, ...groups], used, id, on),
  })
}

function setExcluded(editor: ProfileEditor, key: string, excluded: boolean) {
  const all = editor.view.groups.flatMap((group) =>
    group.formats.map((f) => ({ id: memberKey(group.id, f.id) }))
  )
  update(editor, {
    excluded: toggled(all, editor.form.value.excluded, key, excluded),
  })
}

/** How many of the user's own scores go away because nothing in the profile uses them now. */
const lostScores = ({ view, form }: ProfileEditor, formats: ProfileFormat[]) =>
  formats.filter(
    (f) => f.id in form.value.scores && !usesFormat(view, form.value, f.id)
  ).length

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
        <Input
          className="w-24 text-right tabular-nums"
          inputMode="numeric"
          aria-label={`${format.name} score`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error && id}
          placeholder={NO_SCORE}
          value={text}
          onChange={(e) => change(e.target.value)}
          onBlur={() => {
            if (own?.trim() === "") change()
          }}
        />
        <ResetToGuide
          compact
          hidden={own === undefined}
          subject={`${format.name} score`}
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

/** A custom format or a group: a checkbox when the profile can stop using it, then its score. */
function FormatRow(props: {
  name: string
  on: boolean
  /** Absent when the profile cannot change it. */
  onToggle?: (on: boolean) => void
  /** Shows the checkbox, but locks it. */
  required?: boolean
  readOnly: boolean
  strong?: boolean
  /** What turning it off removes. */
  loss?: string
  score?: ReactNode
}) {
  const { name, on, required, readOnly, loss } = props
  const id = useId()
  const hasCheckbox = !readOnly && (props.onToggle !== undefined || required)
  return (
    <div className="flex min-h-10 items-start gap-2 py-1">
      {hasCheckbox && (
        <Checkbox
          id={id}
          className="mt-2"
          checked={on}
          disabled={required}
          onCheckedChange={(checked) => props.onToggle?.(checked === true)}
          aria-describedby={loss && `${id}-loss`}
        />
      )}
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 py-1.5">
        <Label
          {...(hasCheckbox && { htmlFor: id })}
          className={cn(
            "leading-snug font-normal wrap-anywhere",
            props.strong && "font-medium",
            !on && "text-muted-foreground"
          )}
        >
          {name}
        </Label>
        {required && !readOnly && (
          <span className="text-xs text-muted-foreground">Required</span>
        )}
        {readOnly && !on && (
          <span className="text-xs text-muted-foreground">Off</span>
        )}
        {loss && (
          <span
            id={`${id}-loss`}
            className={cn("text-xs", STATUS_TONES.attention.text)}
          >
            {loss}
          </span>
        )}
      </span>
      {on && props.score}
    </div>
  )
}

function Section(props: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 text-sm">
      <h3 id={id} className="font-heading text-base font-semibold">
        {props.title}
      </h3>
      {props.children}
    </section>
  )
}

/** Custom formats that come in one by one: from the guide profile, or added individually. */
function Formats(
  props: PartProps & { formats: ProfileFormat[]; fixed?: boolean }
) {
  const { editor, fixed } = props
  const { used } = editor.form.value
  return (
    <ul className="flex flex-col divide-y">
      {props.formats.map((format) => {
        const on = fixed === true || used.includes(format.id)
        return (
          <li key={format.id}>
            <FormatRow
              name={format.name}
              on={on}
              readOnly={editor.readOnly}
              loss={on ? undefined : lossText(lostScores(editor, [format]), 0)}
              onToggle={
                fixed ? undefined : (next) => setUsed(editor, format.id, next)
              }
              score={<ScoreField editor={editor} format={format} />}
            />
          </li>
        )
      })}
    </ul>
  )
}

/** A group with its custom formats under it while the profile uses it. */
function Group(props: PartProps & { group: ProfileGroup }) {
  const { editor, group } = props
  const { used, excluded } = editor.form.value
  const on = used.includes(group.id)
  const loss = lossText(
    lostScores(editor, group.formats),
    group.formats.filter((f) => excluded.includes(memberKey(group.id, f.id)))
      .length
  )
  return (
    <li>
      <FormatRow
        strong
        name={group.name}
        on={on}
        readOnly={editor.readOnly}
        loss={on ? undefined : loss}
        onToggle={(next) => setUsed(editor, group.id, next)}
      />
      {on && (
        <ul
          aria-label={group.name}
          className="ml-2 flex flex-col divide-y border-l-2 pl-4"
        >
          {group.formats.map((format) => {
            const key = memberKey(group.id, format.id)
            return (
              <li key={format.id}>
                <FormatRow
                  name={format.name}
                  required={format.required}
                  on={!excluded.includes(key)}
                  readOnly={editor.readOnly}
                  onToggle={(next) => setExcluded(editor, key, !next)}
                  score={<ScoreField editor={editor} format={format} />}
                />
              </li>
            )
          })}
        </ul>
      )}
    </li>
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

/**
 * How the profile scores custom formats: the settings that affect every score, then each custom
 * format under the way it gets into the profile. Which groups and custom formats the instance has
 * is set on the Custom Formats page; here the profile only stops using one or changes its score.
 */
export function FormatsPart(props: PartProps & { emptyAction: ReactNode }) {
  const { editor } = props
  const { view, form } = editor
  const { individualFormats, groups, guideFormats } = view
  const isEmpty =
    individualFormats.length + groups.length + guideFormats.length === 0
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
          unset="Default"
          choices={view.scoreSets.map((set) => ({
            value: set,
            name: set === DEFAULT_SCORE_SET ? "Default" : set,
          }))}
          own={form.value.scoreSet}
          guide={view.guide?.scoreSet}
          onChange={(scoreSet) => update(editor, { scoreSet })}
        />
        <ResetOthers editor={editor} />
      </div>
      {isEmpty && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">No custom formats yet</p>
          {props.emptyAction}
        </div>
      )}
      {individualFormats.length > 0 && (
        <Section title="Added individually">
          <Formats editor={editor} formats={individualFormats} />
        </Section>
      )}
      {groups.length > 0 && (
        <Section title="By group">
          <ul className="flex flex-col gap-2">
            {groups.map((group) => (
              <Group key={group.id} editor={editor} group={group} />
            ))}
          </ul>
        </Section>
      )}
      {guideFormats.length > 0 && (
        <Section title="From the guide profile">
          <Formats fixed editor={editor} formats={guideFormats} />
        </Section>
      )}
    </div>
  )
}
