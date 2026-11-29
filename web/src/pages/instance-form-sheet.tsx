import { useState, type FormEvent, type ReactNode } from "react"
import { CircleAlert, FileLock, LoaderCircle, PlugZap, X } from "lucide-react"
import { toast } from "sonner"

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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
import { Switch } from "@/components/ui/switch"

import {
  SERVICE_NAMES,
  type ConnectionTarget,
  type Instance,
  type InstancesBackend,
  type Service,
} from "./instances-backend"

/**
 * What the panel shows: a form for a new instance, a form for a UI-owned instance, or the
 * read-only details of a YAML instance.
 */
export type FormTarget =
  | { mode: "add" }
  | { mode: "edit"; instance: Instance }
  | { mode: "view"; instance: Instance }

type Fields = {
  name: string
  service: Service | ""
  baseUrl: string
  apiKey: string
  deleteOldCustomFormats: boolean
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

function fieldErrors(
  fields: Fields,
  takenNames: string[],
  keyRequired: boolean
): FieldErrors {
  const name = fields.name.trim()
  const errors: FieldErrors = {}
  if (!name) {
    errors.name = "Enter a name"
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

function initialFields(instance?: Instance): Fields {
  if (!instance) {
    return {
      name: "",
      service: "",
      baseUrl: "",
      apiKey: "",
      deleteOldCustomFormats: false,
    }
  }
  const { name, service, baseUrl, deleteOldCustomFormats } = instance
  // The server never returns the stored key, so editing starts with an empty key field
  return { name, service, baseUrl, apiKey: "", deleteOldCustomFormats }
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

/**
 * The Test connection button and its failure alert. `prepare` returns what to test, or nothing
 * when the fields it needs are invalid; `label` names the instance in the result messages.
 */
function ConnectionTest(props: {
  backend: InstancesBackend
  label: string
  prepare: () => ConnectionTarget | undefined
}) {
  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState<{
    label: string
    reason: string
  }>()

  async function run() {
    const target = props.prepare()
    if (!target) return
    const label = props.label
    setTesting(true)
    setTestError(undefined)
    try {
      const { version } = await props.backend.testConnection(target)
      toast.success(
        `${label}: connected to ${SERVICE_NAMES[target.service]} ${version}`
      )
    } catch (error) {
      setTestError({ label, reason: (error as Error).message })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="self-start"
        disabled={testing}
        onClick={run}
      >
        {testing ? <LoaderCircle className="animate-spin" /> : <PlugZap />}
        {testing ? "Testing connection" : "Test connection"}
      </Button>
      {testError && (
        <ResultAlert
          title={`Cannot connect to ${testError.label}`}
          onDismiss={() => setTestError(undefined)}
        >
          {testError.reason} Check the base URL and API key.
        </ResultAlert>
      )}
    </div>
  )
}

type InstanceFormProps = {
  /** The UI-owned instance to edit; absent when adding. */
  instance?: Instance
  /** Names of the other instances; a new name must not match one. */
  takenNames: string[]
  backend: InstancesBackend
  onSaved: (originalName: string | undefined, instance: Instance) => void
}

function InstanceForm({
  instance,
  takenNames,
  backend,
  onSaved,
}: InstanceFormProps) {
  const [fields, setFields] = useState(() => initialFields(instance))
  const [checked, setChecked] = useState<ReadonlySet<CheckedField>>(new Set())
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string>()

  const originalName = instance?.name
  const allErrors = fieldErrors(fields, takenNames, !instance)
  const errors: FieldErrors = Object.fromEntries(
    ALL_FIELDS.filter((f) => checked.has(f)).map((f) => [f, allErrors[f]])
  )
  const displayName = fields.name.trim() || fields.baseUrl.trim()
  const apiKey = fields.apiKey.trim() || undefined

  function update<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((f) => ({ ...f, [key]: value }))
  }

  /** Marks fields as checked and focuses the first invalid one. Returns true when all pass. */
  function check(toCheck: CheckedField[]) {
    setChecked((c) => new Set([...c, ...toCheck]))
    const invalid = toCheck.find((f) => allErrors[f])
    if (invalid) document.getElementById(FIELD_IDS[invalid])?.focus()
    return !invalid
  }

  function prepareTest(): ConnectionTarget | undefined {
    if (!check(CONNECTION_FIELDS) || !fields.service) return undefined
    return {
      service: fields.service,
      baseUrl: fields.baseUrl.trim(),
      apiKey,
      instanceName: originalName,
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!check(ALL_FIELDS) || !fields.service) return
    const settings = {
      name: fields.name.trim(),
      service: fields.service,
      baseUrl: fields.baseUrl.trim(),
      deleteOldCustomFormats: fields.deleteOldCustomFormats,
    }
    setSaving(true)
    setSaveError(undefined)
    try {
      await backend.save(originalName, { ...settings, apiKey })
      onSaved(originalName, { ...instance, ...settings, source: "app" })
    } catch (error) {
      setSaveError((error as Error).message)
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={save} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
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
            onValueChange={(v) => update("service", v as Service)}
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

        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="instance-delete-old">
              Delete old custom formats
            </Label>
            <p
              id="instance-delete-old-description"
              className="text-sm text-muted-foreground"
            >
              Removes custom formats that are no longer in your config or the
              guide.
            </p>
          </div>
          <Switch
            id="instance-delete-old"
            aria-describedby="instance-delete-old-description"
            checked={fields.deleteOldCustomFormats}
            onCheckedChange={(v) => update("deleteOldCustomFormats", v)}
          />
        </div>

        <ConnectionTest
          backend={backend}
          label={displayName}
          prepare={prepareTest}
        />
      </div>

      <SheetFooter className="flex-col gap-3">
        {saveError && (
          <ResultAlert
            title={`${originalName ?? displayName}: save failed`}
            onDismiss={() => setSaveError(undefined)}
          >
            {saveError}
          </ResultAlert>
        )}
        <div className="flex justify-end gap-2">
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </SheetClose>
          <Button type="submit" disabled={saving}>
            {saving && <LoaderCircle className="animate-spin" />}
            {saving ? "Saving" : "Save"}
          </Button>
        </div>
      </SheetFooter>
    </form>
  )
}

function ReadOnlyField(props: { id: string; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Input id={props.id} value={props.value} readOnly />
    </div>
  )
}

/** The read-only details of a YAML instance. Only its YAML file can change it. */
function InstanceDetails(props: {
  instance: Instance
  backend: InstancesBackend
}) {
  const { instance } = props

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
        <Alert>
          <FileLock />
          <AlertTitle>From a YAML file</AlertTitle>
          <AlertDescription>
            Edit the file on the server to change this instance.
          </AlertDescription>
        </Alert>
        <ReadOnlyField id={FIELD_IDS.name} label="Name" value={instance.name} />
        <ReadOnlyField
          id={FIELD_IDS.service}
          label="Service"
          value={SERVICE_NAMES[instance.service]}
        />
        <ReadOnlyField
          id={FIELD_IDS.baseUrl}
          label="Base URL"
          value={instance.baseUrl}
        />
        <ReadOnlyField
          id={FIELD_IDS.apiKey}
          label="API key"
          value="Set in the YAML file"
        />
        <div className="flex items-start justify-between gap-4">
          <Label htmlFor="instance-delete-old">Delete old custom formats</Label>
          <Switch
            id="instance-delete-old"
            checked={instance.deleteOldCustomFormats}
            disabled
          />
        </div>
        <ConnectionTest
          backend={props.backend}
          label={instance.name}
          prepare={() => ({
            service: instance.service,
            baseUrl: instance.baseUrl,
            instanceName: instance.name,
          })}
        />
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

const SHEET_TITLES: Record<FormTarget["mode"], (name?: string) => string> = {
  add: () => "Add instance",
  edit: (name) => `Edit ${name}`,
  view: (name) => name ?? "",
}

/**
 * The side panel for one instance: a form to add or edit a UI-owned instance, or the read-only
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

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 data-[side=right]:w-full">
        <SheetHeader>
          <SheetTitle>{SHEET_TITLES[target.mode](instance?.name)}</SheetTitle>
          <SheetDescription>
            {instance
              ? "Connection settings for this instance."
              : "Connect a Sonarr or Radarr server."}
          </SheetDescription>
        </SheetHeader>
        {target.mode === "view" ? (
          <InstanceDetails instance={target.instance} backend={props.backend} />
        ) : (
          <InstanceForm instance={instance} {...formProps} />
        )}
      </SheetContent>
    </Sheet>
  )
}
