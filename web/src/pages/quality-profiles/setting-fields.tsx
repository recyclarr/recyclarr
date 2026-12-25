import { useId, type ReactNode } from "react"

import { DefaultValue, ResetToDefault } from "@/components/reset-to-default"
import { Label } from "@/components/ui/label"
import { NumberInput } from "@/components/ui/number-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ConfigFormState } from "@/hooks/use-config-form"

import {
  NUMBER_FIELDS,
  type NumberKey,
  type ProfileConfig,
  type ProfileView,
} from "./profile-model"

/** What every part of the profile page works on; the page holds the unsaved changes in `form`. */
export type ProfileEditor = {
  view: ProfileView
  form: ConfigFormState<ProfileConfig>
  /** The service's name, such as "Radarr". */
  service: string
  readOnly: boolean
}

export const NOT_MANAGED = "Not managed"

/** Changes some settings; `field` names the one whose server problem this answers. */
export const update = (
  { form }: ProfileEditor,
  next: Partial<ProfileConfig>,
  field?: string
) => form.change({ ...form.value, ...next }, ...(field ? [field] : []))

/** What a control needs to belong to its label, hint, and error. */
type ControlProps = {
  id: string
  "aria-invalid"?: true
  "aria-describedby"?: string
}

/**
 * One setting: its label, the control with its reset, and its hint and error. A changed one names the
 * guide's value beside the label. Without `children`, for a YAML instance, `text` shows.
 */
export function SettingField(props: {
  label: string
  text: string
  hint?: string
  error?: string
  /** Absent when the guide has no value; `changed` says the user replaced its `value`. */
  guideReset?: { value: string; changed: boolean; onReset: () => void }
  children?: (control: ControlProps) => ReactNode
}) {
  const id = useId()
  const { label, hint, error, guideReset, children } = props
  if (!children) {
    return (
      <div className="flex max-w-md justify-between gap-4 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-right whitespace-pre-line">{props.text}</span>
      </div>
    )
  }
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ")
  return (
    <div className="flex max-w-md flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <Label htmlFor={id}>{label}</Label>
        {guideReset?.changed && <DefaultValue value={guideReset.value} />}
      </div>
      <div className="flex items-center gap-1">
        {children({
          id,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy || undefined,
        })}
        {guideReset && (
          <ResetToDefault
            size="default"
            subject={label.toLowerCase()}
            value={guideReset.value}
            hidden={!guideReset.changed}
            onReset={guideReset.onReset}
          />
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** A whole number. Emptying it returns to the guide's, or leaves the service's own alone. */
export function NumberSetting(props: {
  editor: ProfileEditor
  setting: NumberKey
  label: string
  hint?: string
}) {
  const { editor, setting } = props
  const { view, form, readOnly } = editor
  const field = NUMBER_FIELDS[setting]
  const guide = view.guide && String(view.guide[setting])
  const own = form.value[setting]
  const change = (text?: string) =>
    update(editor, { [setting]: text === guide ? undefined : text }, field)
  return (
    <SettingField
      label={props.label}
      hint={props.hint}
      text={own ?? guide ?? NOT_MANAGED}
      error={form.errorOf(field)}
      guideReset={
        guide === undefined
          ? undefined
          : {
              value: guide,
              changed: own !== undefined,
              onReset: () => change(),
            }
      }
    >
      {readOnly
        ? undefined
        : (control) => (
            <NumberInput
              {...control}
              className="tabular-nums sm:w-40"
              placeholder={NOT_MANAGED}
              value={own ?? guide ?? ""}
              onChange={change}
              onBlur={() => {
                if (own?.trim() === "") change()
              }}
            />
          )}
    </SettingField>
  )
}

// Radix reserves the empty string for "nothing picked"
const UNSET = "unset"

/** A choice from a list. With no guide value or `fallback`, the first choice is "Not managed". */
export function ChoiceSetting(props: {
  editor: ProfileEditor
  field: string
  label: string
  choices: { value: string; name: string }[]
  own?: string
  guide?: string
  /** What an unset choice means; the default is "Not managed". */
  unset?: string
  /** The choice that applies when neither the user nor the guide sets one. */
  fallback?: string
  onChange: (value?: string) => void
}) {
  const { editor, choices, own, guide, onChange } = props
  const unset = props.unset ?? NOT_MANAGED
  const inherited = guide ?? props.fallback
  const value = own ?? inherited
  const nameOf = (v?: string) =>
    v === undefined ? unset : (choices.find((c) => c.value === v)?.name ?? v)
  return (
    <SettingField
      label={props.label}
      text={nameOf(value)}
      error={editor.form.errorOf(props.field)}
      guideReset={
        guide === undefined
          ? undefined
          : {
              value: nameOf(guide),
              changed: own !== undefined,
              onReset: () => onChange(),
            }
      }
    >
      {editor.readOnly
        ? undefined
        : (control) => (
            <Select
              value={value ?? UNSET}
              onValueChange={(next) =>
                onChange(
                  next === UNSET || next === inherited ? undefined : next
                )
              }
            >
              <SelectTrigger {...control} className="w-full sm:w-64">
                <SelectValue>{nameOf(value)}</SelectValue>
              </SelectTrigger>
              <SelectContent position="popper">
                {inherited === undefined && (
                  <SelectItem value={UNSET}>{unset}</SelectItem>
                )}
                {choices.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
    </SettingField>
  )
}
