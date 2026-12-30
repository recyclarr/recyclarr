import { useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { LoaderCircle } from "lucide-react"

import type {
  InstanceResponse,
  SupportedServices,
} from "@/api/generated/recyclarr"
import { MessageAlert } from "@/components/message-alert"
import { Button } from "@/components/ui/button"
import { ButtonPair } from "@/components/ui/button-pair"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

import { errorMessage, SERVICE_NAMES } from "@/lib/instance-display"
import { instanceProblemAlert } from "@/lib/instance-problem-alert"

import {
  ConnectionFields,
  EnabledField,
  NameField,
  TestConnectionButton,
} from "../instance-general/instance-fields"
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
  type CheckedField,
  type FieldErrors,
  type InstanceFields,
} from "../instance-general/instance-form-model"

/**
 * What the panel shows: a form for a new instance, a form for an API instance, or the read-only
 * details of a YAML instance.
 */
export type FormTarget =
  | { mode: "add" }
  | { mode: "edit"; instance: InstanceResponse }
  | { mode: "view"; instance: InstanceResponse }

type InstanceFormProps = {
  /** The API instance to edit; absent when adding. */
  instance?: InstanceResponse
  /** Names of the other instances; a new name must not match one. */
  takenNames: string[]
  onSaved: (instance: InstanceResponse) => void
}

function InstanceForm({ instance, takenNames, onSaved }: InstanceFormProps) {
  const [fields, setFields] = useState(() => initialFields(instance))
  const [checked, setChecked] = useState<ReadonlySet<CheckedField>>(new Set())
  const [stored] = useState(() => sortErrors(instance?.errors ?? []))
  // Server errors about one field, from the stored instance or a failed save; each clears when
  // its field changes
  const [serverErrors, setServerErrors] = useState(stored.fields)

  const originalName = instance?.name
  const write = useMutation({
    mutationFn: (checked: InstanceFields & { service: SupportedServices }) =>
      writeInstance(checked, originalName),
    onSuccess: onSaved,
    onError: (error) =>
      setServerErrors((s) => ({ ...s, ...saveErrors(error).fields })),
  })
  const { test, run } = useConnectionTest(originalName)
  const generalSaveErrors = write.isError ? saveErrors(write.error).general : []
  const allErrors = fieldErrors(fields, takenNames, !instance)
  const errors: FieldErrors = Object.fromEntries(
    ALL_FIELDS.map((f) => [
      f,
      (checked.has(f) ? allErrors[f] : undefined) ?? serverErrors[f],
    ])
  )

  function update<K extends keyof InstanceFields>(
    key: K,
    value: InstanceFields[K]
  ) {
    setFields((f) => ({ ...f, [key]: value }))
    setServerErrors((s) => ({ ...s, [key]: undefined }))
  }

  /** Marks fields as checked and focuses the first invalid one. Returns true when all pass. */
  function check(toCheck: CheckedField[]) {
    setChecked((c) => new Set([...c, ...toCheck]))
    const invalid = toCheck.find((f) => allErrors[f])
    if (invalid) document.getElementById(FIELD_IDS[invalid])?.focus()
    return !invalid
  }

  // Tests only the connection fields, so it checks those alone
  function runTest() {
    if (check(CONNECTION_FIELDS)) run(fields)
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const { service } = fields
    if (check(ALL_FIELDS) && service) write.mutate({ ...fields, service })
  }

  const fieldProps = { fields, errors, update }

  return (
    <form noValidate onSubmit={save} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        {instance && (
          <MessageAlert {...instanceProblemAlert(instance, stored.general)} />
        )}
        <NameField {...fieldProps} />
        <ConnectionFields {...fieldProps} saved={instance !== undefined} />
        <EnabledField {...fieldProps} />
      </div>

      <SheetFooter className="flex-col gap-3">
        {test.isError && (
          <MessageAlert
            title={`Cannot connect to ${test.variables.label}`}
            messages={[errorMessage(test.error)]}
            onDismiss={test.reset}
          />
        )}
        {write.isError && (
          <MessageAlert
            title={`${originalName ?? write.variables.name}: save failed`}
            messages={generalSaveErrors}
            onDismiss={write.reset}
          />
        )}
        {/* On a phone, Test connection spans the top and Cancel and Save share the row below */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <TestConnectionButton testing={test.isPending} onTest={runTest} />
          <ButtonPair>
            <SheetClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </SheetClose>
            <Button type="submit" disabled={write.isPending}>
              {write.isPending && <LoaderCircle className="animate-spin" />}
              {write.isPending ? "Saving" : "Save"}
            </Button>
          </ButtonPair>
        </div>
      </SheetFooter>
    </form>
  )
}

/**
 * The read-only details of a YAML instance, as plain text: only its YAML file can change it. No
 * API key row, because responses never say whether a key is set. No connection test: it exists to
 * check unsaved API instance settings, and a YAML instance's last sync already shows its health.
 */
function InstanceDetails({ instance }: { instance: InstanceResponse }) {
  const rows: [string, string | null | undefined][] = [
    ["File", instance.file],
    ["Name", instance.name],
    ["Service", SERVICE_NAMES[instance.service]],
    ["Base URL", instance.baseUrl],
    ["Enabled", instance.enabled ? "Yes" : "No"],
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        <MessageAlert {...instanceProblemAlert(instance)} />
        <dl className="flex flex-col divide-y text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right wrap-anywhere">
                {value ?? (
                  <span className="text-muted-foreground italic">
                    Not set in the file
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose asChild>
          <Button type="button" variant="outline">
            Close
          </Button>
        </SheetClose>
      </SheetFooter>
    </div>
  )
}

// Only the read-only panel needs a line under its title: it says why nothing can be changed
const SHEET_DESCRIPTIONS: Record<FormTarget["mode"], string | undefined> = {
  add: undefined,
  edit: undefined,
  view: "Edit the file on the server to change this instance.",
}

const SHEET_TITLES: Record<FormTarget["mode"], (name?: string) => string> = {
  add: () => "Add instance",
  edit: (name) => `Edit ${name}`,
  view: (name) => name ?? "",
}

/**
 * The side panel for one instance: a form to add or edit an API instance, or the read-only
 * details of a YAML instance. Closing the panel any way other than a successful save discards
 * the changes.
 */
export function InstanceFormSheet(
  props: Omit<InstanceFormProps, "instance"> & {
    target: FormTarget
    open: boolean
    onOpenChange: (open: boolean) => void
  }
) {
  const { open, onOpenChange, target, ...formProps } = props
  const instance = target.mode === "add" ? undefined : target.instance
  const description = SHEET_DESCRIPTIONS[target.mode]

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        // Radix links the panel to its description; without one, it must be told there is none
        {...(!description && { "aria-describedby": undefined })}
      >
        {/* Right padding keeps a wrapping title clear of the close button */}
        <SheetHeader className="pr-14">
          <SheetTitle>{SHEET_TITLES[target.mode](instance?.name)}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        {target.mode === "view" ? (
          <InstanceDetails instance={target.instance} />
        ) : (
          <InstanceForm instance={instance} {...formProps} />
        )}
      </SheetContent>
    </Sheet>
  )
}
