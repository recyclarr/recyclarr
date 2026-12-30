import { useState } from "react"

import type { InstanceResponse } from "@/api/generated/recyclarr"
import { ConfigForm } from "@/components/config-form"
import { MessageAlert } from "@/components/message-alert"
import { useConfigForm, type SaveProblem } from "@/hooks/use-config-form"
import { errorMessage } from "@/lib/instance-display"
import { instanceProblemAlert } from "@/lib/instance-problem-alert"

import {
  ConnectionFields,
  EnabledField,
  NameField,
  TestConnectionButton,
} from "./instance-fields"
import {
  ALL_FIELDS,
  CONNECTION_FIELDS,
  FIELD_IDS,
  fieldErrors,
  initialFields,
  saveErrors,
  sortErrors,
  useConnectionTest,
  writeInstance,
  type FieldErrors,
  type InstanceFields,
} from "./instance-form-model"

const fieldProblems = (errors: FieldErrors): SaveProblem[] =>
  ALL_FIELDS.flatMap((field) => {
    const message = errors[field]
    return message ? [{ field, message }] : []
  })

/** The problems of a write the server refused, or that never reached it. */
function writeProblems(error: unknown): SaveProblem[] {
  const { fields, general } = saveErrors(error)
  return [
    ...general.map((line) =>
      typeof line === "string" ? { message: line } : line
    ),
    ...fieldProblems(fields),
  ]
}

/**
 * The name, enabled setting, and connection of a new instance, or of the API instance `instance`.
 * A connection test checks only the connection fields. `onSaved` gets the instance as the server
 * stored it, before the form counts its changes as saved.
 */
export function InstanceForm(props: {
  title: string
  instance?: InstanceResponse
  /** Names of the other instances; a new name must not match one. */
  takenNames: string[]
  onSaved: (instance: InstanceResponse) => void
}) {
  const { instance, takenNames, onSaved } = props
  const [stored] = useState(() => sortErrors(instance?.errors ?? []))
  const [savedProblems] = useState(() => fieldProblems(stored.fields))
  const [testing, setTesting] = useState(false)
  const { test, run } = useConnectionTest(instance?.name)
  const problemsOf = (fields: InstanceFields) =>
    fieldErrors(fields, takenNames, !instance)

  const form = useConfigForm({
    saved: initialFields(instance),
    savedProblems,
    validate: (fields) => fieldProblems(problemsOf(fields)),
    onSave: async (fields) => {
      const { service } = fields
      // Checked by `validate`; this only tells the compiler
      if (!service) return []
      try {
        onSaved(await writeInstance({ ...fields, service }, instance?.name))
        return []
      } catch (error) {
        return writeProblems(error)
      }
    },
  })

  const fields = form.value
  const invalid = problemsOf(fields)
  // A test marks its own fields before the user has saved
  const errors: FieldErrors = Object.fromEntries(
    ALL_FIELDS.map((f) => [
      f,
      form.errorOf(f) ??
        (testing && CONNECTION_FIELDS.includes(f) ? invalid[f] : undefined),
    ])
  )

  function runTest() {
    setTesting(true)
    const first = CONNECTION_FIELDS.find((f) => invalid[f])
    if (first) document.getElementById(FIELD_IDS[first])?.focus()
    else run(fields)
  }

  const fieldProps = {
    fields,
    errors,
    update: <K extends keyof InstanceFields>(
      key: K,
      value: InstanceFields[K]
    ) => form.change({ ...fields, [key]: value }, key),
  }

  return (
    <ConfigForm title={props.title} form={form}>
      {instance && (
        <MessageAlert {...instanceProblemAlert(instance, stored.general)} />
      )}
      <div className="flex max-w-md flex-col gap-4">
        <NameField {...fieldProps} />
        <EnabledField {...fieldProps} />
      </div>
      <section className="flex max-w-md flex-col gap-4">
        <h2 className="font-heading text-lg font-semibold">Connection</h2>
        <ConnectionFields {...fieldProps} saved={instance !== undefined} />
        <div>
          <TestConnectionButton testing={test.isPending} onTest={runTest} />
        </div>
        {test.isError && (
          <MessageAlert
            title={`Cannot connect to ${test.variables.label}`}
            messages={[errorMessage(test.error)]}
            onDismiss={test.reset}
          />
        )}
      </section>
    </ConfigForm>
  )
}
