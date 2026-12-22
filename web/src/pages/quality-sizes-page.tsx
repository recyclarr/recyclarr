import { toast } from "sonner"

import { ConfigForm } from "@/components/config-form"
import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { QualitySizesEditor } from "@/components/quality-sizes-editor"
import { useConfigForm, type SaveProblem } from "@/hooks/use-config-form"
import {
  sizeProblems,
  type SizesConfig,
  type SizeType,
} from "@/lib/quality-sizes"

const TITLE = "Quality Sizes"

/**
 * Everything the page shows; only `config` is what the page saves. `scope` says which profiles
 * the sizes reach when that is not all of them.
 */
export type QualitySizesView = {
  config: SizesConfig
  types: SizeType[]
  preferredLimit: number
  scope?: string
}

function Editor(props: {
  instance: ConfigInstance
  view: QualitySizesView
  onSave: (config: SizesConfig) => Promise<SaveProblem[]>
}) {
  const { types, preferredLimit, config } = props.view
  const form = useConfigForm({
    saved: config,
    validate: (value) => sizeProblems(types, value, preferredLimit),
    onSave: props.onSave,
    onSaved: () => toast.success(`${props.instance.name}: ${TITLE} saved`),
  })
  const readOnly = props.instance.file !== undefined
  const editor = (
    <QualitySizesEditor
      types={types}
      preferredLimit={preferredLimit}
      value={form.value}
      optional
      errorOf={form.errorOf}
      onChange={readOnly ? undefined : form.change}
    />
  )
  if (readOnly) return editor
  return (
    <ConfigForm title={TITLE} form={form}>
      {editor}
    </ConfigForm>
  )
}

/**
 * The quality sizes of an instance: which guide sizes it starts from and what the user changed.
 * The page is the same for every service and version; its data says which profiles the sizes
 * reach.
 */
export function QualitySizesPage(props: {
  instance: ConfigInstance
  data: ConfigData<QualitySizesView>
  onSave: (config: SizesConfig) => Promise<SaveProblem[]>
}) {
  const { data } = props
  return (
    <ConfigPage
      title={TITLE}
      description={data.state === "ready" ? data.value.scope : undefined}
      instance={props.instance}
      data={data}
    >
      {(view) => (
        <Editor instance={props.instance} view={view} onSave={props.onSave} />
      )}
    </ConfigPage>
  )
}
