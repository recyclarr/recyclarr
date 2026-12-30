import {
  SIZE_COLUMN_NAMES,
  SIZE_COLUMNS,
  sizeText,
  type SizesInUse,
} from "@/lib/quality-sizes"

import { ReadOnlyField } from "./read-only-field"
import { DefaultValue } from "./reset-to-default"
import { SkipBadge } from "./skip-badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table"

/**
 * The values of quality sizes that the user only reads, such as those of a YAML instance. A size
 * that differs from the guide's shows the guide's under it, except a preferred size that the ratio
 * above the table places. A quality whose sizes syncs skip says why. The page names the sizes and
 * says where they come from.
 */
export function QualitySizesTable(props: { sizes: SizesInUse }) {
  const { preferredRatio, qualities } = props.sizes
  return (
    <div className="flex max-w-form flex-col gap-4">
      {preferredRatio !== undefined && (
        <ReadOnlyField label="Preferred ratio" value={String(preferredRatio)} />
      )}
      {qualities.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>MB per minute</TableHead>
              {SIZE_COLUMNS.map((c) => (
                <TableHead key={c} className="text-right">
                  {SIZE_COLUMN_NAMES[c]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {qualities.map((quality) => (
              <TableRow key={quality.name}>
                <TableCell className="align-top whitespace-normal">
                  <div className="flex flex-col items-start gap-1">
                    {quality.name}
                    <SkipBadge reason={quality.skipReason} />
                  </div>
                </TableCell>
                {SIZE_COLUMNS.map((c) => {
                  const { value, guideValue } = quality[c]
                  const fromRatio =
                    c === "preferred" && preferredRatio !== undefined
                  return (
                    <TableCell
                      key={c}
                      // Wraps "Default: 1999" on a phone, so every column fits
                      className="text-right align-top whitespace-normal tabular-nums"
                    >
                      <div className="flex flex-col items-end">
                        {sizeText(value)}
                        {value !== guideValue && !fromRatio && (
                          <DefaultValue value={sizeText(guideValue)} />
                        )}
                      </div>
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
