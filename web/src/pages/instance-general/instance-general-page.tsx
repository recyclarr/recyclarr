import { useState } from "react"
import { toast } from "sonner"

import type { InstanceResponse } from "@/api/generated/recyclarr"
import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { configInstance, type LiveInstance } from "@/lib/config-instance"
import { instanceProblemAlert } from "@/lib/instance-problem-alert"

import { ConnectionSection, MainFields } from "./instance-fields"
import { InstanceForm } from "./instance-form"
import { initialFields } from "./instance-form-model"

/** The locked form of a YAML instance. It has no connection test, which checks unsaved settings. */
function LockedInstance({ instance }: { instance: InstanceResponse }) {
  const fieldProps = {
    fields: initialFields(instance),
    errors: {},
    update: () => {},
    readOnly: true,
  }
  return (
    <div className="flex flex-col gap-8">
      <MainFields {...fieldProps} />
      <ConnectionSection {...fieldProps} saved />
    </div>
  )
}

function EditInstance(props: {
  instance: InstanceResponse
  takenNames: string[]
  onSaved: (instance: InstanceResponse) => void
}) {
  // The saved instance starts a fresh form, so the key the user typed does not stay on the page
  const [saved, setSaved] = useState({ instance: props.instance, count: 0 })
  return (
    <InstanceForm
      key={saved.count}
      title="General"
      instance={saved.instance}
      takenNames={props.takenNames}
      onSaved={(instance) => {
        setSaved(({ count }) => ({ instance, count: count + 1 }))
        toast.success(`${instance.name}: saved`)
        props.onSaved(instance)
      }}
    />
  )
}

/** The form of an API instance shows its problems itself, beside the fields they are about. */
function generalInstance(live: LiveInstance): ConfigInstance {
  const fromYaml = live.instance.source === "yaml"
  return {
    ...configInstance(live),
    readOnly: fromYaml,
    problem: fromYaml ? instanceProblemAlert(live.instance) : undefined,
  }
}

/**
 * The name, enabled setting, and connection of one instance. The user edits and tests an API
 * instance here; a YAML instance shows the same form locked.
 */
export function InstanceGeneralPage(props: {
  name: string
  data: ConfigData<LiveInstance>
  /** Names of the other instances; a new name must not match one. */
  takenNames: string[]
  /** The user saved a change, which can include the name. */
  onSaved: (instance: InstanceResponse) => void
}) {
  const { data } = props
  return (
    <ConfigPage
      title="General"
      instance={
        data.state === "ready"
          ? generalInstance(data.value)
          : { name: props.name }
      }
      data={data}
    >
      {({ instance }) =>
        instance.source === "yaml" ? (
          <LockedInstance instance={instance} />
        ) : (
          <EditInstance
            instance={instance}
            takenNames={props.takenNames}
            onSaved={props.onSaved}
          />
        )
      }
    </ConfigPage>
  )
}
