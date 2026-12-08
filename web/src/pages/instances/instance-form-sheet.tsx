import { useState, type FormEvent, type ReactNode } from "react"
import { useMutation } from "@tanstack/react-query"
import { CircleAlert, LoaderCircle, PlugZap, X } from "lucide-react"
import { toast } from "sonner"

import { ApiError } from "@/api/fetch"
import {
  instancesCreate,
  instancesTest,
  instancesTestSaved,
  instancesUpdate,
  type InstanceResponse,
  type ProblemResponse,
  type SupportedServices,
  type TestSavedInstanceRequest,
} from "@/api/generated/recyclarr"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SecretInput } from "@/components/ui/secret-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

import {
  errorMessage,
  problemEffect,
  SERVICE_NAMES,
} from "@/lib/instance-display"

/**
 * What the panel shows: a form for a new instance, a form for an API instance, or the read-only
 * details of a YAML instance.
 */
export type FormTarget =
  | { mode: "add" }
  | { mode: "edit"; instance: InstanceResponse }
  | { mode: "view"; instance: InstanceResponse }

/**
 * What to test: unsaved settings, or the saved instance `savedName` with `overrides` replacing its
 * saved values (an absent key means the saved key).
 */
type ConnectionTarget =
  | { service: SupportedServices; baseUrl: string; apiKey: string }
  | {
      service: SupportedServices
      savedName: string
      overrides: TestSavedInstanceRequest
    }

function testConnection(target: ConnectionTarget) {
  return "savedName" in target
    ? instancesTestSaved(target.savedName, target.overrides)
    : instancesTest(target)
}

type Fields = {
  name: string
  service: SupportedServices | ""
  baseUrl: string
  apiKey: string
  enabled: boolean
}

type CheckedField = "name" | "service" | "baseUrl" | "apiKey"
type FieldErrors = Partial<Record<CheckedField, string>>

const ALL_FIELDS: CheckedField[] = ["name", "service", "baseUrl", "apiKey"]
const CONNECTION_FIELDS: CheckedField[] = ["service", "baseUrl", "apiKey"]

const FIELD_IDS: Record<CheckedField, string> = {
  name: "instance-name",
  service: "instance-service",
  baseUrl: "instance-base-url",
  apiKey: "instance-api-key",
}

function isHttpUrl(value: string) {
  return /^https?:\/\//i.test(value) && URL.canParse(value)
}

/** The name is part of the instance's URL, so the server refuses these characters. */
function hasRefusedCharacter(name: string) {
  return Array.from(name).some((c) => {
    const code = c.charCodeAt(0)
    return "/\\?#".includes(c) || code < 0x20 || code === 0x7f
  })
}

function fieldErrors(
  fields: Fields,
  takenNames: string[],
  keyRequired: boolean
): FieldErrors {
  const name = fields.name.trim()
  const errors: FieldErrors = {}
  if (!name) {
    errors.name = "Enter a name"
  } else if (hasRefusedCharacter(name)) {
    errors.name = "Remove / \\ ? # from the name"
  } else if (takenNames.some((n) => n.toLowerCase() === name.toLowerCase())) {
    errors.name = `An instance named ${name} already exists`
  }
  if (!fields.service) errors.service = "Pick a service"
  if (!isHttpUrl(fields.baseUrl.trim())) {
    errors.baseUrl = "Start the URL with http:// or https://"
  }
  if (keyRequired && !fields.apiKey.trim()) {
    errors.apiKey = "Enter the API key"
  }
  return errors
}

function initialFields(instance?: InstanceResponse): Fields {
  if (!instance) {
    return { name: "", service: "", baseUrl: "", apiKey: "", enabled: true }
  }
  const { name, service, baseUrl, enabled } = instance
  // The server never returns the stored key, so editing starts with an empty key field
  return { name, service, baseUrl: baseUrl ?? "", apiKey: "", enabled }
}

type ServerErrors = { fields: FieldErrors; general: string[] }

const SERVER_FIELDS: readonly string[] = ["name", "baseUrl", "apiKey"]

/**
 * Sorts server errors into those about one form field and the rest. Several errors about one
 * field share its error slot.
 */
function sortErrors(errors: ProblemResponse[]): ServerErrors {
  const sorted: ServerErrors = { fields: {}, general: [] }
  for (const { field, detail } of errors) {
    if (field && SERVER_FIELDS.includes(field)) {
      const key = field as CheckedField
      sorted.fields[key] = [sorted.fields[key], detail]
        .filter(Boolean)
        .join(" ")
    } else {
      sorted.general.push(detail)
    }
  }
  return sorted
}

/** A failed save's errors: Problem Details problems by field, or one plain reason. */
function saveErrors(error: unknown): ServerErrors {
  const problems =
    error instanceof ApiError ? error.problem?.problems : undefined
  if (!problems?.length) return { fields: {}, general: [errorMessage(error)] }
  return sortErrors(problems)
}

/** Why the server does not use the instance's latest settings, and what syncs do meanwhile. */
function ProblemAlert(props: { instance: InstanceResponse; errors: string[] }) {
  const effect = problemEffect(props.instance)
  if (!effect || props.errors.length === 0) return null
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{effect}</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4">
          {props.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

function FieldError(props: { field: CheckedField; error?: string }) {
  if (!props.error) return null
  return (
    <p
      id={`${FIELD_IDS[props.field]}-error`}
      className="text-sm text-destructive"
    >
      {props.error}
    </p>
  )
}

/** Links a field to its error text, plus any `hintId` that always describes it. */
function describeProps(field: CheckedField, error?: string, hintId?: string) {
  const describedBy = [hintId, error && `${FIELD_IDS[field]}-error`]
    .filter(Boolean)
    .join(" ")
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
  }
}

function ResultAlert(props: {
  title: string
  children: ReactNode
  onDismiss: () => void
}) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>{props.title}</AlertTitle>
      <AlertDescription>{props.children}</AlertDescription>
      <AlertAction>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={props.onDismiss}
        >
          <X />
        </Button>
      </AlertAction>
    </Alert>
  )
}

/** A connection test; success shows a pop-up, and a failure stays on the mutation for an alert. */
function useConnectionTest() {
  return useMutation({
    mutationFn: ({ target }: { target: ConnectionTarget; label: string }) =>
      testConnection(target),
    onSuccess: ({ version }, { target, label }) =>
      toast.success(
        `${label}: connected to ${SERVICE_NAMES[target.service]} v${version}`
      ),
  })
}

type Settings = {
  name: string
  service: SupportedServices
  baseUrl: string
  apiKey?: string
  enabled: boolean
}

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
    // A write without a key keeps the stored key
    mutationFn: ({ name, service, baseUrl, apiKey, enabled }: Settings) =>
      originalName === undefined
        ? instancesCreate({
            name,
            service,
            baseUrl,
            apiKey: apiKey ?? "",
            enabled,
          })
        : instancesUpdate(originalName, { name, baseUrl, apiKey, enabled }),
    onSuccess: onSaved,
    onError: (error) =>
      setServerErrors((s) => ({ ...s, ...saveErrors(error).fields })),
  })
  const test = useConnectionTest()
  const generalSaveErrors = write.isError ? saveErrors(write.error).general : []
  const allErrors = fieldErrors(fields, takenNames, !instance)
  const errors: FieldErrors = Object.fromEntries(
    ALL_FIELDS.map((f) => [
      f,
      (checked.has(f) ? allErrors[f] : undefined) ?? serverErrors[f],
    ])
  )
  const displayName = fields.name.trim() || fields.baseUrl.trim()
  const apiKey = fields.apiKey.trim() || undefined

  function update<K extends keyof Fields>(key: K, value: Fields[K]) {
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
    if (!check(CONNECTION_FIELDS) || !fields.service) return
    const baseUrl = fields.baseUrl.trim()
    const target: ConnectionTarget =
      originalName === undefined
        ? { service: fields.service, baseUrl, apiKey: apiKey ?? "" }
        : {
            service: fields.service,
            savedName: originalName,
            overrides: { baseUrl, apiKey },
          }
    test.mutate({ target, label: displayName })
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!check(ALL_FIELDS) || !fields.service) return
    write.mutate({
      name: fields.name.trim(),
      service: fields.service,
      baseUrl: fields.baseUrl.trim(),
      apiKey,
      enabled: fields.enabled,
    })
  }

  return (
    <form noValidate onSubmit={save} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        {instance && (
          <ProblemAlert instance={instance} errors={stored.general} />
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor={FIELD_IDS.name}>Name</Label>
          <Input
            id={FIELD_IDS.name}
            placeholder="sonarr-main"
            value={fields.name}
            onChange={(e) => update("name", e.target.value)}
            {...describeProps("name", errors.name)}
          />
          <FieldError field="name" error={errors.name} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={FIELD_IDS.service}>Service</Label>
          <Select
            value={fields.service}
            onValueChange={(v) => update("service", v as SupportedServices)}
            disabled={instance !== undefined}
          >
            <SelectTrigger
              id={FIELD_IDS.service}
              className="w-full"
              {...describeProps("service", errors.service)}
            >
              <SelectValue placeholder="Pick a service" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sonarr">Sonarr</SelectItem>
              <SelectItem value="radarr">Radarr</SelectItem>
            </SelectContent>
          </Select>
          <FieldError field="service" error={errors.service} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={FIELD_IDS.baseUrl}>Base URL</Label>
          <Input
            id={FIELD_IDS.baseUrl}
            type="url"
            inputMode="url"
            placeholder="http://localhost:8989"
            value={fields.baseUrl}
            onChange={(e) => update("baseUrl", e.target.value)}
            {...describeProps("baseUrl", errors.baseUrl)}
          />
          <FieldError field="baseUrl" error={errors.baseUrl} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={FIELD_IDS.apiKey}>API key</Label>
          <SecretInput
            id={FIELD_IDS.apiKey}
            secretName="API key"
            value={fields.apiKey}
            onChange={(e) => update("apiKey", e.target.value)}
            {...describeProps(
              "apiKey",
              errors.apiKey,
              instance && "instance-api-key-hint"
            )}
          />
          {instance && (
            <p
              id="instance-api-key-hint"
              className="text-sm text-muted-foreground"
            >
              Leave blank to keep the current key.
            </p>
          )}
          <FieldError field="apiKey" error={errors.apiKey} />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id="instance-enabled"
              checked={fields.enabled}
              onCheckedChange={(checked) => update("enabled", checked === true)}
              aria-describedby="instance-enabled-hint"
            />
            <Label htmlFor="instance-enabled">Enabled</Label>
          </div>
          <p
            id="instance-enabled-hint"
            className="text-sm text-muted-foreground"
          >
            When off, scheduled syncs and Sync all skip this instance.
          </p>
        </div>
      </div>

      <SheetFooter className="flex-col gap-3">
        {test.isError && (
          <ResultAlert
            title={`Cannot connect to ${test.variables.label}`}
            onDismiss={test.reset}
          >
            {errorMessage(test.error)}
          </ResultAlert>
        )}
        {write.isError && generalSaveErrors.length > 0 && (
          <ResultAlert
            title={`${originalName ?? write.variables.name}: save failed`}
            onDismiss={write.reset}
          >
            {generalSaveErrors.join(" ")}
          </ResultAlert>
        )}
        {/* One row when the panel fits all three buttons; otherwise Test connection spans the
            top and Cancel and Save share the row below */}
        <div className="@container">
          <div className="flex flex-col gap-2 @xs:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={test.isPending}
              onClick={runTest}
            >
              {test.isPending ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <PlugZap />
              )}
              {test.isPending ? "Testing connection" : "Test connection"}
            </Button>
            <div className="grid grid-cols-2 gap-2 @xs:ml-auto @xs:flex">
              <SheetClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </SheetClose>
              <Button type="submit" disabled={write.isPending}>
                {write.isPending && <LoaderCircle className="animate-spin" />}
                {write.isPending ? "Saving" : "Save"}
              </Button>
            </div>
          </div>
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
        <ProblemAlert
          instance={instance}
          errors={instance.errors.map((e) => e.detail)}
        />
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
        className="gap-0 data-[side=right]:w-full"
        // Radix links the panel to its description; without one, it must be told there is none
        {...(!description && { "aria-describedby": undefined })}
      >
        <SheetHeader>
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
