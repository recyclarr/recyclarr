import { useState } from "react"
import { deepEqual } from "@tanstack/react-router"

import type { AlertLine } from "@/components/message-alert"

/**
 * Why a save failed. `field` names the setting that caused it, in the page's own terms; one
 * without a field shows at the top of the page. `link` leads to the page that fixes it.
 */
export type SaveProblem = {
  field?: string
  message: string
  docs?: AlertLine["docs"]
  link?: AlertLine["link"]
}

/**
 * The unsaved changes of a configuration page and what happens when the user saves them. The page
 * holds the whole value here, so its side panels and parts can close without losing changes.
 *
 * Settings are checked with `validate` when the user saves, then again on each change. `onSave`
 * resolves to the problems the server reported, none when it stored the value; a server problem
 * about a field clears when the user changes that field. `onFailed` gets the problems of a save
 * that stored nothing, whether `validate` or the server found them. `savedProblems` are those the
 * server already reports about the saved value; each shows until the user changes its field.
 *
 * `saved` can change while the page is open, such as after an edit to a YAML file. The form follows
 * it until the user changes something, and never replaces unsaved changes.
 */
export function useConfigForm<T>(options: {
  saved: T
  savedProblems?: SaveProblem[]
  validate?: (value: T) => SaveProblem[]
  onSave: (value: T) => Promise<SaveProblem[]>
  onSaved?: () => void
  onFailed?: (problems: SaveProblem[]) => void
}) {
  const { savedProblems = [], validate, onSave, onSaved, onFailed } = options
  const [base, setBase] = useState(options.saved)
  const [value, setValue] = useState(options.saved)
  const [checking, setChecking] = useState(false)
  const [serverProblems, setServerProblems] = useState(savedProblems)
  const [saving, setSaving] = useState(false)
  const [failures, setFailures] = useState(0)
  const [seen, setSeen] = useState(options.saved)
  const dirty = !deepEqual(value, base)

  if (!deepEqual(options.saved, seen)) {
    setSeen(options.saved)
    if (!dirty) {
      setBase(options.saved)
      setValue(options.saved)
    }
  }

  const problems = [
    ...(checking && validate ? validate(value) : []),
    ...serverProblems,
  ]

  /** Replaces the value; `fields` are the settings that changed. */
  function change(next: T, ...fields: string[]) {
    setValue(next)
    setServerProblems((all) =>
      all.filter((p) => !p.field || !fields.includes(p.field))
    )
  }

  function cancel() {
    setValue(base)
    setChecking(false)
    setServerProblems(savedProblems)
  }

  function fail(found: SaveProblem[]) {
    setFailures((n) => n + 1)
    onFailed?.(found)
  }

  async function save() {
    setChecking(false)
    setServerProblems([])
    const invalid = validate?.(value) ?? []
    if (invalid.length > 0) {
      setChecking(true)
      fail(invalid)
      return
    }
    setSaving(true)
    const reported = await onSave(value)
    setSaving(false)
    if (reported.length > 0) {
      setServerProblems(reported)
      fail(reported)
      return
    }
    setBase(value)
    onSaved?.()
  }

  return {
    value,
    change,
    save,
    cancel,
    saving,
    /** How many saves failed so far, so the form can react to each one. */
    failures,
    dirty,
    /** Problems without a field. */
    general: problems.filter((p) => !p.field),
    /** The error text of a setting. */
    errorOf: (field: string) =>
      problems.find((p) => p.field === field)?.message,
    /** How many settings whose field starts with `prefix` have an error. */
    errorCount: (prefix: string) =>
      problems.filter((p) => p.field?.startsWith(prefix)).length,
    /** Fields with an error, in the order `validate` and the server report them. */
    invalidFields: problems.flatMap((p) => p.field ?? []),
  }
}

export type ConfigFormState<T> = ReturnType<typeof useConfigForm<T>>
