import { Fragment, useId, useState } from "react"
import { Plus } from "lucide-react"
import { toast } from "sonner"

import { ConfigForm } from "@/components/config-form"
import {
  ConfigPage,
  type ConfigData,
  type ConfigInstance,
} from "@/components/config-page"
import { ErrorMark } from "@/components/error-mark"
import { ListRowButton, ListRowLink, RowList } from "@/components/list-row"
import { PickerSheet } from "@/components/picker-sheet"
import { SearchInput } from "@/components/search-input"
import { SearchMatch } from "@/components/search-match"
import { SidePanel } from "@/components/side-panel"
import { SkipBadge } from "@/components/skip-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  useConfigForm,
  type ConfigFormState,
  type SaveProblem,
} from "@/hooks/use-config-form"
import { usePanel } from "@/hooks/use-panel"
import { SERVICE_NAMES } from "@/lib/instance-display"

import {
  formatField,
  foundProfiles,
  instanceFormats,
  instanceParts,
  matches,
  profileParts,
  type CustomFormatsConfig,
  type CustomFormatsView,
  type Names,
  type SourcePart,
  type UsedFormat,
} from "./custom-formats-model"

const TITLE = "Custom Formats"

type Form = ConfigFormState<CustomFormatsConfig>

function NothingYet(props: { onAdd?: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>No custom formats yet</CardTitle>
        <CardDescription>
          Quality profiles from the guide bring their own.
        </CardDescription>
      </CardHeader>
      {props.onAdd && (
        <CardFooter>
          <Button type="button" onClick={props.onAdd}>
            <Plus /> Add custom formats
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

function NameList(props: { names: Names; search?: string }) {
  const { shown, more } = props.names
  return (
    <>
      <SearchMatch text={shown.join(", ")} term={props.search} />
      {more > 0 && `, and ${more} more`}
    </>
  )
}

/** The ways a custom format comes in, such as "Group: Audio · Added individually". */
function SourceLine(props: { parts: SourcePart[]; search?: string }) {
  return props.parts.map(({ label, names }, i) => (
    <Fragment key={label}>
      {/* The dot stays at the end of a line that wraps */}
      {i > 0 && "\u00a0· "}
      {label}
      {names && (
        <>
          : <NameList names={names} search={props.search} />
        </>
      )}
    </Fragment>
  ))
}

/** Where a custom format comes from, and why the search found it. */
function FormatLine(props: { format: UsedFormat; search: string }) {
  const { format, search } = props
  const profiles = foundProfiles(format, search)
  return (
    <>
      <SourceLine parts={instanceParts(format, search)} search={search} />
      {profiles && (
        <span className="block">
          Used by <NameList names={profiles} search={search} />
        </span>
      )}
    </>
  )
}

/** Every custom format in the instance, with the search that filters them. */
function Formats(props: {
  formats: UsedFormat[]
  form: Form
  onOpen: (format: UsedFormat) => void
}) {
  const { formats, form, onOpen } = props
  const [search, setSearch] = useState("")
  const found = formats.filter((f) => matches(f, search))
  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        label="Search custom formats"
        placeholder="Search by name, group, or profile"
        value={search}
        onChange={setSearch}
      />
      {found.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No custom formats match &quot;{search.trim()}&quot;
        </p>
      ) : (
        <RowList label={TITLE}>
          {found.map((format) => {
            const errors = form.errorCount(formatField(format.id))
            return (
              <li key={format.id}>
                <ListRowButton
                  name={format.name}
                  status={
                    <>
                      <SkipBadge reason={format.skipReason} />
                      <ErrorMark count={errors} />
                    </>
                  }
                  search={search}
                  line={<FormatLine format={format} search={search} />}
                  data-invalid={errors > 0}
                  onClick={() => onOpen(format)}
                />
              </li>
            )
          })}
        </RowList>
      )}
    </div>
  )
}

function DeleteOld(props: { form: Form; service: string; readOnly: boolean }) {
  const { form, readOnly } = props
  const id = useId()
  const label = "Delete old custom formats"
  return (
    <div className="flex flex-col gap-2 text-sm">
      {readOnly ? (
        <p>
          <span className="font-medium">{label}</span>:{" "}
          {form.value.deleteOld ? "Yes" : "No"}
        </p>
      ) : (
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            checked={form.value.deleteOld}
            onCheckedChange={(checked) =>
              form.change(
                { ...form.value, deleteOld: checked === true },
                "deleteOld"
              )
            }
            aria-describedby={`${id}-hint`}
          />
          <Label htmlFor={id}>{label}</Label>
        </div>
      )}
      <p id={`${id}-hint`} className="text-muted-foreground">
        Deletes the ones Recyclarr added to {props.service} but no longer syncs.
      </p>
    </div>
  )
}

/** Who uses the custom format of the opened row; one that nobody uses can be removed. */
function FormatPanel(props: {
  format: UsedFormat
  open: boolean
  onOpenChange: (open: boolean) => void
  error?: string
  onRemove?: () => void
}) {
  const { format, error, onRemove } = props
  const unused = format.usedBy.length === 0
  return (
    <SidePanel
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={format.name}
      footer={
        unused &&
        onRemove && (
          <Button
            type="button"
            variant="destructive"
            className="self-start"
            onClick={onRemove}
          >
            Remove
          </Button>
        )
      }
    >
      {error && <p className="text-sm text-destructive">{error}</p>}
      {unused ? (
        <p className="text-sm">
          Unused. It gets a score once a profile adds it.
        </p>
      ) : (
        <section className="flex flex-col gap-2 text-sm">
          <h3 className="font-heading text-base font-semibold">
            Used by profiles
          </h3>
          <RowList label="Used by profiles">
            {format.usedBy.map(({ profile, href, sources }) => (
              <li key={profile}>
                <ListRowLink
                  to={href}
                  name={profile}
                  line={<SourceLine parts={profileParts(sources)} />}
                />
              </li>
            ))}
          </RowList>
        </section>
      )}
    </SidePanel>
  )
}

type Adding = { adding: boolean; onAddingChange: (adding: boolean) => void }

function Editor(
  props: Adding & {
    instance: ConfigInstance
    view: CustomFormatsView
    onSave: (config: CustomFormatsConfig) => Promise<SaveProblem[]>
  }
) {
  const { instance, view, onAddingChange } = props
  const { readOnly = false } = instance
  const form = useConfigForm({
    saved: view.config,
    onSave: props.onSave,
    onSaved: () => toast.success(`${instance.name}: ${TITLE} saved`),
  })
  const panel = usePanel<UsedFormat>()
  const config = form.value
  const formats = instanceFormats(view, config)

  function remove({ id }: UsedFormat) {
    form.change(
      { ...config, unused: config.unused.filter((u) => u !== id) },
      formatField(id)
    )
    panel.close()
  }

  const content = (
    <>
      <DeleteOld
        form={form}
        service={SERVICE_NAMES[instance.service]}
        readOnly={readOnly}
      />
      {formats.length === 0 ? (
        <NothingYet onAdd={readOnly ? undefined : () => onAddingChange(true)} />
      ) : (
        <Formats formats={formats} form={form} onOpen={panel.show} />
      )}
    </>
  )
  return (
    <>
      {readOnly ? (
        <div className="flex flex-col gap-8">{content}</div>
      ) : (
        <ConfigForm title={TITLE} form={form}>
          {content}
        </ConfigForm>
      )}
      {panel.target && (
        <FormatPanel
          key={panel.key}
          // The target itself, so a removed one stays shown while its panel closes
          format={panel.target}
          open={panel.open}
          onOpenChange={panel.onOpenChange}
          error={form.errorOf(formatField(panel.target.id))}
          onRemove={
            readOnly ? undefined : () => panel.target && remove(panel.target)
          }
        />
      )}
      {!readOnly && (
        <PickerSheet
          open={props.adding}
          onOpenChange={onAddingChange}
          noun="custom formats"
          items={{
            state: "ready",
            items: view.guide.map((f) => ({
              ...f,
              added: formats.some((used) => used.id === f.id),
            })),
          }}
          onAdd={(picked) =>
            form.change({
              ...config,
              unused: [...config.unused, ...picked],
            })
          }
        />
      )}
    </>
  )
}

/**
 * Every custom format in an instance and why it is there: added individually, by a group, or by a
 * guide profile, and for which profiles. Profiles decide that on their own pages; a row's panel
 * links there. Only what belongs to no profile is edited here: custom formats that sync without
 * one, and whether Recyclarr deletes those it no longer syncs.
 */
export function CustomFormatsPage(props: {
  instance: ConfigInstance
  data: ConfigData<CustomFormatsView>
  onSave: (config: CustomFormatsConfig) => Promise<SaveProblem[]>
}) {
  const [adding, setAdding] = useState(false)
  return (
    <ConfigPage
      title={TITLE}
      instance={props.instance}
      data={props.data}
      actions={
        !props.instance.readOnly && (
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add custom formats
          </Button>
        )
      }
    >
      {(view) => (
        <Editor
          instance={props.instance}
          view={view}
          onSave={props.onSave}
          adding={adding}
          onAddingChange={setAdding}
        />
      )}
    </ConfigPage>
  )
}
