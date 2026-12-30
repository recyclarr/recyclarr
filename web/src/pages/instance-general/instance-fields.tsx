import type { ReactNode } from "react"
import { LoaderCircle, PlugZap } from "lucide-react"

import type { SupportedServices } from "@/api/generated/recyclarr"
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
  FIELD_IDS,
  type CheckedField,
  type FieldErrors,
  type InstanceFields,
} from "./instance-form-model"

type FieldProps = {
  fields: InstanceFields
  errors: FieldErrors
  update: <K extends keyof InstanceFields>(
    key: K,
    value: InstanceFields[K]
  ) => void
  /** Locks the fields of a YAML instance, which only its file can change. */
  readOnly?: boolean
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

export function NameField({ fields, errors, update, readOnly }: FieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={FIELD_IDS.name}>Name</Label>
      <Input
        id={FIELD_IDS.name}
        readOnly={readOnly}
        placeholder="sonarr-main"
        value={fields.name}
        onChange={(e) => update("name", e.target.value)}
        {...describeProps("name", errors.name)}
      />
      <FieldError field="name" error={errors.name} />
    </div>
  )
}

export function EnabledField({
  fields,
  update,
  readOnly,
}: Omit<FieldProps, "errors">) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Checkbox
          id="instance-enabled"
          readOnly={readOnly}
          checked={fields.enabled}
          onCheckedChange={(checked) => update("enabled", checked === true)}
          aria-describedby="instance-enabled-hint"
        />
        <Label htmlFor="instance-enabled">Enabled</Label>
      </div>
      <p id="instance-enabled-hint" className="text-sm text-muted-foreground">
        When off, scheduled syncs and Sync all skip this instance.
      </p>
    </div>
  )
}

/** What the General page shows above its Connection section. */
export function MainFields(props: FieldProps) {
  return (
    <div className="flex max-w-form flex-col gap-4">
      <NameField {...props} />
      <EnabledField {...props} />
    </div>
  )
}

type ConnectionProps = FieldProps & { saved: boolean }

/** The Connection section of the General page; `children` follow the fields. */
export function ConnectionSection({
  children,
  ...props
}: ConnectionProps & { children?: ReactNode }) {
  return (
    <section className="flex max-w-form flex-col gap-4">
      <h2 className="font-heading text-lg font-semibold">Connection</h2>
      <ConnectionFields {...props} />
      {children}
    </section>
  )
}

/**
 * The service, base URL, and API key. With `saved`, the instance exists: its service cannot
 * change, and an empty key keeps the stored one. With `readOnly`, there is no key, because
 * responses never say whether one is set.
 */
export function ConnectionFields({
  fields,
  errors,
  update,
  saved,
  readOnly,
}: ConnectionProps) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={FIELD_IDS.service}>Service</Label>
        <Select
          value={fields.service}
          onValueChange={(v) => update("service", v as SupportedServices)}
          readOnly={saved}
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
          readOnly={readOnly}
          placeholder={
            readOnly ? "Not set in the file" : "http://localhost:8989"
          }
          value={fields.baseUrl}
          onChange={(e) => update("baseUrl", e.target.value)}
          {...describeProps("baseUrl", errors.baseUrl)}
        />
        <FieldError field="baseUrl" error={errors.baseUrl} />
      </div>

      {!readOnly && (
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
              saved ? "instance-api-key-hint" : undefined
            )}
          />
          {saved && (
            <p
              id="instance-api-key-hint"
              className="text-sm text-muted-foreground"
            >
              Leave blank to keep the current key.
            </p>
          )}
          <FieldError field="apiKey" error={errors.apiKey} />
        </div>
      )}
    </>
  )
}

export function TestConnectionButton(props: {
  testing: boolean
  onTest: () => void
}) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={props.testing}
      onClick={props.onTest}
    >
      {props.testing ? <LoaderCircle className="animate-spin" /> : <PlugZap />}
      {props.testing ? "Testing connection" : "Test connection"}
    </Button>
  )
}
