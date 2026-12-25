import { useId } from "react"

import { MessageAlert } from "@/components/message-alert"
import { QualitySizesEditor } from "@/components/quality-sizes-editor"
import { TextLink } from "@/components/text-link"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SortableGroupList } from "@/components/ui/sortable-group-list"
import { NO_SIZES } from "@/lib/quality-sizes"

import {
  missingQualities,
  NAME_FIELD,
  QUALITIES_FIELD,
  shownQualities,
  UNTIL_QUALITY_FIELD,
  upgradeTargets,
  withQualities,
  type ProfileSizes,
} from "./profile-model"
import {
  ChoiceSetting,
  NOT_MANAGED,
  NumberSetting,
  SettingField,
  update,
  type ProfileEditor,
} from "./setting-fields"

type PartProps = { editor: ProfileEditor }

const choice = (value: string) => ({ value, name: value })

export function GeneralPart({ editor }: PartProps) {
  const { view, form, readOnly } = editor
  const { value: config } = form
  const { guide } = view
  const changeName = (name?: string) =>
    update(
      editor,
      { name: guide && name === guide.name ? undefined : name },
      NAME_FIELD
    )
  return (
    <div className="flex flex-col gap-4">
      <SettingField
        label="Name"
        text={config.name ?? guide?.name ?? ""}
        error={form.errorOf(NAME_FIELD)}
        guideReset={
          guide && {
            value: guide.name,
            changed: config.name !== undefined,
            onReset: () => changeName(),
          }
        }
      >
        {readOnly
          ? undefined
          : (control) => (
              <Input
                {...control}
                value={config.name ?? guide?.name ?? ""}
                onChange={(e) => changeName(e.target.value)}
              />
            )}
      </SettingField>
      {view.languages && (
        <ChoiceSetting
          editor={editor}
          field="general:language"
          label="Language"
          choices={view.languages.map(choice)}
          own={config.language}
          guide={guide?.language}
          onChange={(language) =>
            update(editor, { language }, "general:language")
          }
        />
      )}
    </div>
  )
}

export function QualitiesPart({ editor }: PartProps) {
  const { view, form, service, readOnly } = editor
  const id = useId()
  const config = form.value
  const error = form.errorOf(QUALITIES_FIELD)
  const mark = `Not in ${service}`
  const missing = config.qualities ? [] : missingQualities(view, config)
  const items = shownQualities(view, config, mark)
  return (
    <div className="flex flex-col gap-4">
      {missing.length > 0 && (
        <MessageAlert
          severity="warning"
          title="Syncs skip this profile"
          messages={[
            `${service} does not have these qualities from the guide: ${missing.join(", ")}.`,
          ]}
        />
      )}
      {error && (
        // Takes the focus after a failed save, since no single row holds the error
        <p
          data-invalid
          tabIndex={-1}
          className="text-sm text-destructive outline-none"
        >
          {error}
        </p>
      )}
      <SortableGroupList
        label="Qualities"
        items={items}
        onChange={
          readOnly
            ? undefined
            : (next) =>
                form.change(
                  withQualities(view, config, next),
                  QUALITIES_FIELD,
                  UNTIL_QUALITY_FIELD
                )
        }
      />
      {readOnly ? (
        <SettingField
          label="Unlisted qualities first"
          text={config.othersFirst ? "Yes" : "No"}
        />
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <div className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={config.othersFirst}
              onCheckedChange={(checked) =>
                update(editor, { othersFirst: checked === true })
              }
              aria-describedby={`${id}-hint`}
            />
            <Label htmlFor={id}>Unlisted qualities first</Label>
          </div>
          <p id={`${id}-hint`} className="text-muted-foreground">
            Qualities that neither you nor the guide placed. They stay off.
          </p>
        </div>
      )}
    </div>
  )
}

const UPGRADE_CHOICES = [
  { value: "yes", name: "Allowed" },
  { value: "no", name: "Not allowed" },
]

const upgradeChoice = (allowed?: boolean) => {
  if (allowed === undefined) return undefined
  return allowed ? "yes" : "no"
}

export function UpgradesPart({ editor }: PartProps) {
  const { view, form } = editor
  const { value: config } = form
  const { guide } = view
  const allowed = config.upgrades ?? guide?.upgrades
  return (
    <div className="flex flex-col gap-4">
      <ChoiceSetting
        editor={editor}
        field="upgrades:allowed"
        label="Upgrades"
        choices={UPGRADE_CHOICES}
        own={upgradeChoice(config.upgrades)}
        guide={upgradeChoice(guide?.upgrades)}
        onChange={(next) =>
          update(
            editor,
            { upgrades: next === undefined ? undefined : next === "yes" },
            UNTIL_QUALITY_FIELD
          )
        }
      />
      {allowed && (
        <>
          <ChoiceSetting
            editor={editor}
            field={UNTIL_QUALITY_FIELD}
            label="Upgrade until quality"
            choices={upgradeTargets(view, config).map(choice)}
            own={config.untilQuality}
            guide={guide?.untilQuality}
            onChange={(untilQuality) =>
              update(editor, { untilQuality }, UNTIL_QUALITY_FIELD)
            }
          />
          <NumberSetting
            editor={editor}
            setting="untilScore"
            label="Upgrade until score"
          />
          <NumberSetting
            editor={editor}
            setting="minUpgradeScore"
            label="Minimum score increase"
          />
        </>
      )}
    </div>
  )
}

type OwnSizes = Extract<ProfileSizes, { kind: "perProfile" }>

function InstanceSizesLink(props: { href: string }) {
  return (
    <TextLink to={props.href} className="self-start">
      Quality Sizes of this instance
    </TextLink>
  )
}

const OWN = "own"

/** The sizes of one profile, where the service keeps sizes for each profile. */
function PerProfileSizes(
  props: PartProps & { sizes: OwnSizes; instanceSizesHref: string }
) {
  const { editor, sizes } = props
  const { form, readOnly } = editor
  const own = form.value.sizes
  const { types, preferredLimit, guideType, instanceSizes } = sizes
  const inherited = guideType ? { ...NO_SIZES, type: guideType } : instanceSizes
  // Starting from the sizes in effect, so that switching alone changes nothing
  const start = { ...inherited, type: inherited.type ?? types[0].type }
  return (
    <div className="flex flex-col gap-6">
      {sizes.notice && (
        <MessageAlert
          severity="info"
          title="Sizes changed"
          messages={[sizes.notice]}
        />
      )}
      <ChoiceSetting
        editor={editor}
        field="sizes:source"
        label="Sizes from"
        unset={guideType ? "The guide" : "This instance"}
        choices={[{ value: OWN, name: "This profile" }]}
        own={own && OWN}
        onChange={(source) =>
          update(editor, { sizes: source === OWN ? start : undefined })
        }
      />
      {!own && !guideType && (
        <InstanceSizesLink href={props.instanceSizesHref} />
      )}
      <QualitySizesEditor
        types={types}
        preferredLimit={preferredLimit}
        value={own ?? inherited}
        errorOf={form.errorOf}
        onChange={
          own && !readOnly
            ? (next, ...fields) =>
                form.change({ ...form.value, sizes: next }, ...fields)
            : undefined
        }
      />
    </div>
  )
}

/**
 * The profile's quality sizes. Where every profile shares the instance's sizes, it only leads to
 * them; the page's data decides which of the two it is.
 */
export function SizesPart(props: PartProps & { instanceSizesHref: string }) {
  const { sizes } = props.editor.view
  if (sizes.kind === "perProfile") {
    return <PerProfileSizes {...props} sizes={sizes} />
  }
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p>
        All profiles in this instance share its sizes:{" "}
        {sizes.instanceType ?? NOT_MANAGED.toLowerCase()}.
      </p>
      <InstanceSizesLink href={props.instanceSizesHref} />
    </div>
  )
}
