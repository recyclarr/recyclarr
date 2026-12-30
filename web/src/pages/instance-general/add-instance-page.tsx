import type { InstanceResponse } from "@/api/generated/recyclarr"
import { PageHeader } from "@/components/page-header"

import { InstanceForm } from "./instance-form"

/** The General page of an instance that does not exist yet. Saving creates it. */
export function AddInstancePage(props: {
  /** Names of the instances the server has; the new name must not match one. */
  takenNames: string[]
  onSaved: (instance: InstanceResponse) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Add instance" />
      <InstanceForm
        title="New instance"
        takenNames={props.takenNames}
        onSaved={props.onSaved}
      />
    </div>
  )
}
