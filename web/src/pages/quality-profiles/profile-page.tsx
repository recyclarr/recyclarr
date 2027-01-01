import { useState, type ReactNode } from "react"

import { ConfigForm } from "@/components/config-form"
import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { DeleteButton } from "@/components/delete-button"
import { ListDetail, type ListDetailItem } from "@/components/list-detail"
import { ResetToDefault } from "@/components/reset-to-default"
import { SwitchButton, type SwitchItem } from "@/components/switch-button"
import { useConfigForm, type SaveProblem } from "@/hooks/use-config-form"
import { configChangedToast } from "@/lib/config-toast"
import { counted } from "@/lib/guide-config"
import { SERVICE_NAMES } from "@/lib/instance-display"

import { FormatPickers, FormatsPart, type Adding } from "./formats-part"
import {
  partOf,
  PARTS,
  profileName,
  profileProblems,
  QUALITIES_FIELD,
  type PartKey,
  type ProfileConfig,
  type ProfileView,
} from "./profile-model"
import {
  GeneralPart,
  QualitiesPart,
  SizesPart,
  UpgradesPart,
} from "./profile-parts"
import { NOT_MANAGED, update, type ProfileEditor } from "./setting-fields"

/** Who decides the quality list, when that is not the guide. */
function qualitiesLine({ view, form, readOnly }: ProfileEditor) {
  if (form.value.qualities) {
    return view.guide && !readOnly
      ? "Your list. Guide updates no longer change it."
      : undefined
  }
  return view.guide?.qualities.length ? undefined : NOT_MANAGED
}

function partItems(
  editor: ProfileEditor,
  onAdd: (adding: Adding) => void
): Record<PartKey, Pick<ListDetailItem, "line" | "content">> {
  const { view, form, readOnly } = editor
  const line = qualitiesLine(editor)
  const listIsChanged = view.guide && form.value.qualities && !readOnly
  return {
    general: { content: <GeneralPart editor={editor} /> },
    qualities: {
      line: line && (
        <div className="flex items-center gap-1">
          <p className="text-sm text-muted-foreground">{line}</p>
          {listIsChanged && (
            <ResetToDefault
              subject="qualities"
              onReset={() =>
                update(editor, { qualities: undefined }, QUALITIES_FIELD)
              }
            />
          )}
        </div>
      ),
      content: <QualitiesPart editor={editor} />,
    },
    upgrades: { content: <UpgradesPart editor={editor} /> },
    formats: {
      content: <FormatsPart editor={editor} onAdd={onAdd} />,
    },
    sizes: { content: <SizesPart editor={editor} /> },
  }
}

type PartChoice = {
  part?: PartKey
  onPartChange: (part: PartKey) => void
}

function Editor(
  props: PartChoice & {
    instance: ConfigInstance
    view: ProfileView
    onSave: (config: ProfileConfig) => Promise<SaveProblem[]>
  }
) {
  const { instance, view, part, onPartChange } = props
  const { readOnly = false } = instance
  const name = profileName(view) || "New profile"

  /** Opens the first part with an error, unless the open one has some. */
  function showErrors(problems: SaveProblem[]) {
    const wrong = problems.map((p) => p.field && partOf(p.field))
    const first = PARTS.find((p) => wrong.includes(p.key))
    if (first && !(part && wrong.includes(part))) onPartChange(first.key)
  }

  const form = useConfigForm({
    saved: view.config,
    validate: (value) => profileProblems(view, value),
    onSave: props.onSave,
    onSaved: () => configChangedToast(instance, `${name} saved`),
    onFailed: showErrors,
  })
  const editor: ProfileEditor = {
    view,
    form,
    readOnly,
    service: SERVICE_NAMES[instance.service],
  }
  const [adding, setAdding] = useState<Adding>()
  const items = partItems(editor, setAdding)
  const parts: ReactNode = (
    <ListDetail
      label="Profile settings"
      items={PARTS.map(({ key, name: title }) => ({
        key,
        name: title,
        errors: form.errorCount(`${key}:`),
        line: items[key].line,
        content: <div className="max-w-form">{items[key].content}</div>,
      }))}
      picked={part}
      onPick={(key) => {
        const next = PARTS.find((p) => p.key === key)
        if (next) onPartChange(next.key)
      }}
    />
  )
  if (readOnly) return parts
  return (
    <>
      <ConfigForm title={name} form={form}>
        {parts}
      </ConfigForm>
      <FormatPickers
        editor={editor}
        adding={adding}
        onAddingChange={setAdding}
      />
    </>
  )
}

/** What kind of profile it is, with the guide's name for it when the user gave it another one. */
function kindOf(view: ProfileView) {
  const { guide } = view
  if (!guide) return "User-defined profile"
  return profileName(view) === guide.name
    ? "Guide-backed profile"
    : `Guide-backed profile (${guide.name})`
}

/** What deleting the profile does, with the scores that go with it. */
function deleteResult(view: ProfileView, service: string) {
  const count = Object.keys(view.config.scores).length
  const scores = count > 0 ? `, with ${counted(count, "custom score")}` : ""
  return `will be deleted from Recyclarr${scores}. It stays in ${service}.`
}

/**
 * One quality profile of an instance, as Recyclarr will sync it. Its settings are split into parts
 * with one Save, because they depend on each other: upgrades stop at a quality the profile allows.
 * A setting has the guide's value until the user changes it. `part` names the open part; the page
 * reports opening another through `onPartChange`, and opens the part with an error itself when a
 * save fails. The page is the same for every service and version: its data says which settings
 * exist and where the quality sizes come from.
 */
export function ProfilePage(
  props: PartChoice & {
    instance: ConfigInstance
    data: ConfigData<ProfileView>
    /** The instance's profiles, this one included; absent for a new profile. */
    profiles?: SwitchItem[]
    onSave: (config: ProfileConfig) => Promise<SaveProblem[]>
    /**
     * Deletes the saved profile at once; absent for a new profile. Throws an `Error` with a plain
     * sentence.
     */
    onDelete?: () => Promise<void>
    onDeleted: () => void
  }
) {
  const { data, instance, profiles, onDelete, onDeleted, ...editor } = props
  const view = data.state === "ready" ? data.value : undefined
  return (
    <ConfigPage
      title={view ? profileName(view) || "New profile" : "Quality profile"}
      description={view && kindOf(view)}
      instance={instance}
      data={data}
      actions={
        view && (
          <>
            {onDelete && !instance.readOnly && (
              <DeleteButton
                kind="quality profile"
                name={profileName(view)}
                result={deleteResult(view, SERVICE_NAMES[instance.service])}
                remove={onDelete}
                onDeleted={onDeleted}
              />
            )}
            {profiles && (
              <SwitchButton
                kind="profile"
                current={profileName(view)}
                items={profiles}
              />
            )}
          </>
        )
      }
    >
      {(value) => <Editor {...editor} instance={instance} view={value} />}
    </ConfigPage>
  )
}
