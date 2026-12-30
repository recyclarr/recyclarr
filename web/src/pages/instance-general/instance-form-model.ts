import { useMutation } from "@tanstack/react-query"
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
import type { AlertLine } from "@/components/message-alert"
import { errorMessage, serviceLabel } from "@/lib/instance-display"
import { problemLine } from "@/lib/instance-problem-alert"

/** What the user edits about an instance. An empty `service` is a new instance without one yet. */
export type InstanceFields = {
  name: string
  service: SupportedServices | ""
  baseUrl: string
  apiKey: string
  enabled: boolean
}

export type CheckedField = "name" | "service" | "baseUrl" | "apiKey"
export type FieldErrors = Partial<Record<CheckedField, string>>

export const ALL_FIELDS: CheckedField[] = [
  "name",
  "service",
  "baseUrl",
  "apiKey",
]
export const CONNECTION_FIELDS: CheckedField[] = [
  "service",
  "baseUrl",
  "apiKey",
]

export const FIELD_IDS: Record<CheckedField, string> = {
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

/** What is wrong with each field. `takenNames` are the names of the other instances. */
export function fieldErrors(
  fields: InstanceFields,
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

export function initialFields(instance?: InstanceResponse): InstanceFields {
  if (!instance) {
    return { name: "", service: "", baseUrl: "", apiKey: "", enabled: true }
  }
  const { name, service, baseUrl, enabled } = instance
  // The server never returns the stored key, so editing starts with an empty key field
  return { name, service, baseUrl: baseUrl ?? "", apiKey: "", enabled }
}

type ServerErrors = { fields: FieldErrors; general: (string | AlertLine)[] }

const SERVER_FIELDS: readonly string[] = ["name", "baseUrl", "apiKey"]

/**
 * Sorts server errors into those about one form field and the rest. Several errors about one
 * field share its error slot.
 */
export function sortErrors(errors: ProblemResponse[]): ServerErrors {
  const sorted: ServerErrors = { fields: {}, general: [] }
  errors.forEach((problem, i) => {
    const { field, detail } = problem
    if (field && SERVER_FIELDS.includes(field)) {
      const key = field as CheckedField
      sorted.fields[key] = [sorted.fields[key], detail]
        .filter(Boolean)
        .join(" ")
    } else {
      sorted.general.push(problemLine(problem, i))
    }
  })
  return sorted
}

/** A failed save's errors: Problem Details problems by field, or one plain reason. */
export function saveErrors(error: unknown): ServerErrors {
  const problems =
    error instanceof ApiError ? error.problem?.problems : undefined
  if (!problems?.length) return { fields: {}, general: [errorMessage(error)] }
  return sortErrors(problems)
}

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

function connectionTarget(
  fields: InstanceFields,
  service: SupportedServices,
  savedName?: string
): ConnectionTarget {
  const baseUrl = fields.baseUrl.trim()
  const apiKey = fields.apiKey.trim()
  return savedName === undefined
    ? { service, baseUrl, apiKey }
    : {
        service,
        savedName,
        overrides: { baseUrl, apiKey: apiKey || undefined },
      }
}

/**
 * Tests the connection settings in a form, saved or not. `savedName` is the instance the form
 * edits; an empty key then means the stored key. Success shows a pop-up, and a failure stays on
 * `test` for an alert. The caller checks the connection fields before `run`.
 */
export function useConnectionTest(savedName?: string) {
  const test = useMutation({
    mutationFn: ({ target }: { target: ConnectionTarget; label: string }) =>
      testConnection(target),
    onSuccess: ({ version }, { target, label }) =>
      toast.success(
        `${label}: connected to ${serviceLabel(target.service, version)}`
      ),
  })
  function run(fields: InstanceFields) {
    if (!fields.service) return
    test.mutate({
      target: connectionTarget(fields, fields.service, savedName),
      label: fields.name.trim() || fields.baseUrl.trim(),
    })
  }
  return { test, run }
}

/**
 * Stores checked fields as a new instance, or as the instance `savedName`. For a saved instance,
 * an empty key keeps the stored one.
 */
export function writeInstance(
  fields: InstanceFields & { service: SupportedServices },
  savedName?: string
) {
  const { service, enabled } = fields
  const name = fields.name.trim()
  const baseUrl = fields.baseUrl.trim()
  const apiKey = fields.apiKey.trim()
  return savedName === undefined
    ? instancesCreate({ name, service, baseUrl, apiKey, enabled })
    : instancesUpdate(savedName, {
        name,
        baseUrl,
        apiKey: apiKey || undefined,
        enabled,
      })
}
