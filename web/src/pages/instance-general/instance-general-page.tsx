import { useState } from "react"
import { toast } from "sonner"

import {
  instancesDelete,
  type InstanceResponse,
} from "@/api/generated/recyclarr"
import { ConfigPage, type ConfigData } from "@/components/config-page"
import { DeleteDialog } from "@/components/delete-dialog"
import { ListRow } from "@/components/list-row"
import { MessageAlert } from "@/components/message-alert"
import { SettingText } from "@/components/setting-text"
import { Button } from "@/components/ui/button"
import { configInstance, type LiveInstance } from "@/lib/config-instance"
import { SERVICE_NAMES } from "@/lib/instance-display"
import { instanceProblemAlert } from "@/lib/instance-problem-alert"

import { InstanceForm } from "./instance-form"

/**
 * The settings of a YAML instance, which only its file can change. It has no API key, because
 * responses never say whether a key is set, and no connection test, because that checks unsaved
 * settings and the last sync already shows whether the connection works.
 */
function InstanceSettings({ instance }: { instance: InstanceResponse }) {
  return (
    <div className="flex flex-col gap-8">
      <MessageAlert {...instanceProblemAlert(instance)} />
      <div className="flex flex-col gap-3">
        <SettingText label="Name" value={instance.name} />
        <SettingText label="Enabled" value={instance.enabled ? "Yes" : "No"} />
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-semibold">Connection</h2>
        <SettingText label="Service" value={SERVICE_NAMES[instance.service]} />
        <SettingText
          label="Base URL"
          value={instance.baseUrl ?? "Not set in the file"}
        />
      </section>
    </div>
  )
}

function DeleteInstance(props: { name: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <ListRow
        name="Delete instance"
        control={
          <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
            Delete
          </Button>
        }
      />
      <DeleteDialog
        kind="instance"
        name={props.name}
        result="will be removed from your config."
        open={open}
        onOpenChange={setOpen}
        remove={() => instancesDelete(props.name)}
        onDeleted={props.onDeleted}
      />
    </>
  )
}

function EditInstance(props: {
  instance: InstanceResponse
  takenNames: string[]
  onSaved: (instance: InstanceResponse) => void
  onDeleted: () => void
}) {
  // The saved instance starts a fresh form, so the key the user typed does not stay on the page
  const [saved, setSaved] = useState({ instance: props.instance, count: 0 })
  return (
    <div className="flex flex-col gap-8">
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
      <DeleteInstance name={saved.instance.name} onDeleted={props.onDeleted} />
    </div>
  )
}

/**
 * The name, enabled setting, and connection of one instance. The user edits, tests, and deletes
 * an API instance here; a YAML instance shows the same settings as plain text.
 */
export function InstanceGeneralPage(props: {
  name: string
  data: ConfigData<LiveInstance>
  /** Names of the other instances; a new name must not match one. */
  takenNames: string[]
  /** The user saved a change, which can include the name. */
  onSaved: (instance: InstanceResponse) => void
  onDeleted: () => void
}) {
  const { data } = props
  return (
    <ConfigPage
      title="General"
      instance={
        data.state === "ready"
          ? configInstance(data.value)
          : { name: props.name }
      }
      data={data}
    >
      {({ instance }) =>
        instance.source === "yaml" ? (
          <InstanceSettings instance={instance} />
        ) : (
          <EditInstance
            instance={instance}
            takenNames={props.takenNames}
            onSaved={props.onSaved}
            onDeleted={props.onDeleted}
          />
        )
      }
    </ConfigPage>
  )
}
