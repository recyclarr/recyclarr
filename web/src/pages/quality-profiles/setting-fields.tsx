import { useId, type ReactNode } from "react"

import { ResetToGuide } from "@/components/reset-to-guide"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
 * One setting: its label, with "Reset to guide" beside it once the user replaced the guide's value,
 * the control, and its hint and error. Without `children`, for a YAML instance, `text` shows.
 */
export function SettingField(props: {
  label: string
  text: string
  hint?: string
  error?: string
  onReset?: () => void
  children?: (control: ControlProps) => ReactNode
}) {
  const id = useId()
  const { label, hint, error, children } = props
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
    <div className="flex max-w-md flex-col gap-1">
      {/* One height with and without the reset, so the fields below stay in place */}
      <div className="flex min-h-7 items-center justify-between gap-2 any-pointer-coarse:min-h-11">
        <Label htmlFor={id}>{label}</Label>
        {props.onReset && (
          <ResetToGuide subject={label.toLowerCase()} onReset={props.onReset} />
        )}
      </div>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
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
      onReset={
        guide !== undefined && own !== undefined ? () => change() : undefined
      }
    >
      {readOnly
        ? undefined
        : (control) => (
            <Input
              {...control}
              inputMode="numeric"
              className="tabular-nums sm:w-40"
              placeholder={NOT_MANAGED}
              value={own ?? guide ?? ""}
              onChange={(e) => change(e.target.value)}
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

/** A choice from a list. Without a guide value, the first choice is "Not managed". */
export function ChoiceSetting(props: {
  editor: ProfileEditor
  field: string
  label: string
  choices: { value: string; name: string }[]
  own?: string
  guide?: string
  /** What an unset choice means; the default is "Not managed". */
  unset?: string
  onChange: (value?: string) => void
}) {
  const { editor, choices, own, guide, onChange } = props
  const unset = props.unset ?? NOT_MANAGED
  const value = own ?? guide
  const nameOf = (v?: string) =>
    v === undefined ? unset : (choices.find((c) => c.value === v)?.name ?? v)
  return (
    <SettingField
      label={props.label}
      text={nameOf(value)}
      error={editor.form.errorOf(props.field)}
      onReset={
        guide !== undefined && own !== undefined ? () => onChange() : undefined
      }
    >
      {editor.readOnly
        ? undefined
        : (control) => (
            <Select
              value={value ?? UNSET}
              onValueChange={(next) =>
                onChange(next === UNSET || next === guide ? undefined : next)
              }
            >
              <SelectTrigger {...control} className="w-full sm:w-64">
                <SelectValue>{nameOf(value)}</SelectValue>
              </SelectTrigger>
              <SelectContent position="popper">
                {guide === undefined && (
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
