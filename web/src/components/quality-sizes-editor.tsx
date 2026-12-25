import { useId, type ReactNode } from "react"

import { cn } from "cn"

import {
  effectiveSizes,
  RATIO_FIELD,
  ratioApplies,
  SIZE_COLUMNS,
  sizeField,
  sizeTypeOf,
  UNLIMITED,
  withoutChanges,
  withSize,
  type GuideSize,
  type SizeColumn,
  type SizesConfig,
  type SizeType,
} from "@/lib/quality-sizes"

import { DefaultValue, ResetToDefault } from "./reset-to-default"
import { Label } from "./ui/label"
import { NumberInput } from "./ui/number-input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table"

const COLUMN_NAMES: Record<SizeColumn, string> = {
  min: "Min",
  preferred: "Preferred",
  max: "Max",
}

const NOT_MANAGED = "Not managed"
// Radix reserves the empty string for "nothing picked"
const NO_TYPE = "none"

/** The quality whose sizes stand for a type in the dropdown, since every type has it. */
const PREVIEW_QUALITY = "WEBDL-1080p"

const rangeText = ({ min, max }: GuideSize) =>
  `${min} to ${max ?? UNLIMITED.toLowerCase()}`

function TypeOption({ type, sizes }: SizeType) {
  const sample = sizes.find((s) => s.quality === PREVIEW_QUALITY) ?? sizes[0]
  return (
    <SelectItem value={type}>
      <span className="flex flex-col items-start">
        {type}
        <span className="text-xs text-muted-foreground">
          {sample.quality}: {rangeText(sample)}
        </span>
      </span>
    </SelectItem>
  )
}

type EditorProps = {
  types: SizeType[]
  value: SizesConfig
  /** The largest preferred size the service takes, which a ratio measures against. */
  preferredLimit: number
  /** Whether the user can pick "Not managed", which leaves the sizes alone. */
  optional?: boolean
  errorOf: (field: string) => string | undefined
  /** Gets the new value and the fields that changed; without it, the sizes are text. */
  onChange?: (value: SizesConfig, ...fields: string[]) => void
}

type Change = NonNullable<EditorProps["onChange"]>

function Field(props: {
  id: string
  label: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="flex w-full flex-col gap-2 sm:w-56">
      <Label htmlFor={props.id}>{props.label}</Label>
      {props.children}
      {props.error && (
        <p id={`${props.id}-error`} className="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  )
}

function Options(props: EditorProps & { onChange: Change }) {
  const { value, types, onChange } = props
  const id = useId()
  const ratioError = props.errorOf(RATIO_FIELD)
  return (
    <div className="flex flex-wrap items-start gap-4">
      <Field id={`${id}-type`} label="Type">
        <Select
          value={value.type ?? (props.optional ? NO_TYPE : "")}
          onValueChange={(type) =>
            onChange({ ...value, type: type === NO_TYPE ? undefined : type })
          }
        >
          <SelectTrigger id={`${id}-type`} className="w-full">
            <SelectValue placeholder="Pick a type">
              {value.type ?? (props.optional && NOT_MANAGED)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent position="popper">
            {props.optional && (
              <SelectItem value={NO_TYPE}>{NOT_MANAGED}</SelectItem>
            )}
            {types.map((type) => (
              <TypeOption key={type.type} {...type} />
            ))}
          </SelectContent>
        </Select>
      </Field>
      {value.type && (
        <Field
          id={`${id}-ratio`}
          label="Preferred ratio (0 to 1)"
          error={ratioError}
        >
          <NumberInput
            id={`${id}-ratio`}
            decimal
            placeholder="0.5"
            value={value.ratio}
            onChange={(ratio) => onChange({ ...value, ratio }, RATIO_FIELD)}
            aria-invalid={ratioError ? true : undefined}
            aria-describedby={ratioError && `${id}-ratio-error`}
          />
        </Field>
      )}
    </div>
  )
}

/** One size. An empty one means unlimited, except for the minimum, which returns to the guide's. */
function SizeInput(props: {
  guide: GuideSize
  column: SizeColumn
  text: string
  /** The guide's size, when the user changed it. */
  replaced?: string
  invalid: boolean
  errorId: string
  onChange: (text: string) => void
}) {
  const id = useId()
  const { column, guide } = props
  return (
    <div className="flex min-w-0 flex-col gap-1 @xl:w-24">
      <Label htmlFor={id} className="text-xs text-muted-foreground @xl:sr-only">
        <span className="sr-only">{guide.quality} </span>
        {COLUMN_NAMES[column]}
      </Label>
      <NumberInput
        id={id}
        decimal
        size="sm"
        className={cn(
          "text-right tabular-nums",
          props.replaced !== undefined && "border-primary"
        )}
        value={
          props.text.toLowerCase() === "unlimited" ? UNLIMITED : props.text
        }
        onFocus={(e) => e.target.select()}
        onChange={props.onChange}
        onBlur={() => {
          if (props.text.trim()) return
          props.onChange(column === "min" ? String(guide.min) : UNLIMITED)
        }}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.invalid ? props.errorId : undefined}
      />
      {props.replaced !== undefined && (
        <DefaultValue value={props.replaced} className="text-right" />
      )}
    </div>
  )
}

function SizeRow(props: {
  guide: GuideSize
  config: SizesConfig
  preferredLimit: number
  errorOf: EditorProps["errorOf"]
  onChange: Change
}) {
  const { guide, config, onChange } = props
  const { quality } = guide
  const errorId = useId()
  const texts = effectiveSizes(guide, config, props.preferredLimit)
  const unchanged = withoutChanges(config, quality)
  const defaults = effectiveSizes(guide, unchanged, props.preferredLimit)
  const changes = config.changes[quality]
  const fields = SIZE_COLUMNS.map((c) => sizeField(quality, c))
  const error = fields.map(props.errorOf).find(Boolean)
  const fromRatio = ratioApplies(config)

  return (
    <li className="flex flex-col gap-2 py-3 @xl:py-1.5">
      <div className="grid grid-cols-3 items-start gap-2 @xl:flex">
        <div className="col-span-3 flex min-h-(--control-sm) items-center justify-between gap-2 @xl:contents">
          <span className="min-w-0 flex-1 truncate text-sm font-medium @xl:leading-(--control-sm)">
            {quality}
          </span>
          <div className="@xl:order-last">
            <ResetToDefault
              hidden={!changes}
              subject={quality}
              onReset={() => onChange(unchanged, ...fields)}
            />
          </div>
        </div>
        {SIZE_COLUMNS.map((column) =>
          column === "preferred" && fromRatio ? (
            <div
              key={column}
              className="flex flex-col gap-1 text-sm text-muted-foreground @xl:w-24"
            >
              <span className="text-xs leading-none @xl:sr-only">
                {COLUMN_NAMES[column]}
              </span>
              <span className="px-2.5 text-right leading-(--control-sm) tabular-nums">
                {texts[column]}
              </span>
            </div>
          ) : (
            <SizeInput
              key={column}
              guide={guide}
              column={column}
              text={texts[column]}
              replaced={
                changes?.[column] === undefined ? undefined : defaults[column]
              }
              invalid={props.errorOf(sizeField(quality, column)) !== undefined}
              errorId={errorId}
              onChange={(text) =>
                // The three sizes are checked against each other
                onChange(withSize(config, guide, column, text), ...fields)
              }
            />
          )
        )}
      </div>
      {error && (
        <p id={errorId} className="text-sm text-destructive @xl:text-right">
          {error}
        </p>
      )}
    </li>
  )
}

function EditableSizes(
  props: EditorProps & { onChange: Change; sizes: GuideSize[] }
) {
  const { value, sizes, onChange } = props
  const changedAny = Object.keys(value.changes).length > 0
  return (
    // The cap keeps each quality's name near its sizes on a wide page
    <section aria-label="Sizes" className="@container flex max-w-2xl flex-col">
      <div className="flex items-center gap-1">
        <p className="text-sm text-muted-foreground">
          MB per minute. Leave empty for unlimited.
        </p>
        <ResetToDefault
          subject="all sizes"
          hidden={!changedAny}
          onReset={() => onChange({ ...value, changes: {} })}
        />
      </div>
      {/* Every field names its column, so screen readers skip this row */}
      <div
        aria-hidden
        className="hidden gap-2 border-b py-2 text-sm font-medium @xl:flex"
      >
        <span className="flex-1">Quality</span>
        {SIZE_COLUMNS.map((c) => (
          <span key={c} className="w-24 px-2.5 text-right">
            {COLUMN_NAMES[c]}
          </span>
        ))}
        <span className="w-(--control-sm)" />
      </div>
      <ul className="flex flex-col divide-y @xl:divide-y-0">
        {sizes.map((guide) => (
          <SizeRow
            key={guide.quality}
            guide={guide}
            config={value}
            preferredLimit={props.preferredLimit}
            errorOf={props.errorOf}
            onChange={onChange}
          />
        ))}
      </ul>
    </section>
  )
}

/** Sizes as a plain table, for a YAML instance or for sizes set somewhere else. */
export function SizesTable(
  props: Pick<EditorProps, "types" | "value" | "preferredLimit">
) {
  const { value } = props
  const type = sizeTypeOf(props.types, value)
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:w-80">
        <dt className="text-muted-foreground">Type</dt>
        <dd>{value.type ?? NOT_MANAGED}</dd>
        {value.ratio && (
          <>
            <dt className="text-muted-foreground">Preferred ratio</dt>
            <dd>{value.ratio}</dd>
          </>
        )}
      </dl>
      {type && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>MB per minute</TableHead>
              {SIZE_COLUMNS.map((c) => (
                <TableHead key={c} className="text-right">
                  {COLUMN_NAMES[c]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {type.sizes.map((guide) => {
              const texts = effectiveSizes(guide, value, props.preferredLimit)
              return (
                <TableRow key={guide.quality}>
                  <TableCell className="whitespace-normal">
                    {guide.quality}
                  </TableCell>
                  {SIZE_COLUMNS.map((c) => (
                    <TableCell key={c} className="text-right tabular-nums">
                      {texts[c]}
                    </TableCell>
                  ))}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

/**
 * Edits one set of quality sizes: the guide type to start from, an optional ratio that places
 * every preferred size between its minimum and maximum, and each quality's own sizes. Values the
 * user changed have a sea green border and a reset. The same editor serves an instance's sizes
 * and a profile's own; the page decides which one it holds. Without `onChange`, it is a table.
 */
export function QualitySizesEditor(props: EditorProps) {
  const { onChange } = props
  if (!onChange) return <SizesTable {...props} />
  const type = sizeTypeOf(props.types, props.value)
  return (
    <div className="flex flex-col gap-6">
      <Options {...props} onChange={onChange} />
      {type && (
        <EditableSizes {...props} onChange={onChange} sizes={type.sizes} />
      )}
    </div>
  )
}
