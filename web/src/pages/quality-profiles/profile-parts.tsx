import { useId } from "react"

import { MessageAlert } from "@/components/message-alert"
import { QualitySizesTable } from "@/components/quality-sizes-table"
import { SettingText } from "@/components/setting-text"
import { TextLink } from "@/components/text-link"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SortableGroupList } from "@/components/ui/sortable-group-list"

import {
  missingQualities,
  NAME_FIELD,
  QUALITIES_FIELD,
  shownQualities,
  UNTIL_QUALITY_FIELD,
  upgradeTargets,
  withQualities,
  type SizesSource,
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

const SIZES_SOURCES: Record<SizesSource, string> = {
  profile: "This profile",
  guideProfile: "The guide profile",
  default: "Instance default",
}

/**
 * The profile's quality sizes by name, what sets them, and their values. Only the page's data says
 * which sizes apply, so the part is the same for every service and version.
 */
export function SizesPart(props: PartProps & { instanceSizesHref: string }) {
  const { sizes } = props.editor.view
  if (sizes?.state === "unknown") {
    return (
      <MessageAlert
        title="Cannot connect"
        messages={[sizes.reason]}
        onRetry={sizes.onRetry}
        retrying={sizes.retrying}
      />
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <SettingText
          label="Sizes"
          value={sizes?.inUse.name ?? NOT_MANAGED}
          skipReason={sizes?.inUse.skipReason}
        />
        {sizes && (
          <SettingText label="Set by" value={SIZES_SOURCES[sizes.source]} />
        )}
        {sizes?.skipReason && (
          <SettingText
            label="Sizes in this profile"
            value="Not used"
            skipReason={sizes.skipReason}
          />
        )}
      </div>
      {(!sizes || sizes.source === "default") && (
        <TextLink to={props.instanceSizesHref} className="self-start">
          Quality Sizes of this instance
        </TextLink>
      )}
      {sizes && <QualitySizesTable sizes={sizes.inUse} />}
    </div>
  )
}
