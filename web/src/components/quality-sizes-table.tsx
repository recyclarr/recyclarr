import {
  SIZE_COLUMN_NAMES,
  SIZE_COLUMNS,
  sizeText,
  type SizesInUse,
} from "@/lib/quality-sizes"

import { DefaultValue } from "./reset-to-default"
import { SettingText } from "./setting-text"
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
 * above the table places. The page names the sizes and says where they come from.
 */
export function QualitySizesTable(props: { sizes: SizesInUse }) {
  const { preferredRatio, qualities } = props.sizes
  return (
    // The cap keeps each quality's name near its sizes on a wide page
    <div className="flex max-w-2xl flex-col gap-4">
      {preferredRatio !== undefined && (
        <SettingText label="Preferred ratio" value={String(preferredRatio)} />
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
                  {quality.name}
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
