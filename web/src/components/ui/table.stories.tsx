import preview from "../../../.storybook/preview"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table"

const SCORES = [
  ["BR-DISK", -10000],
  ["Remux Tier 01", 1950],
  ["WEB Tier 01", 1700],
] as const

const meta = preview.meta({
  component: Table,
  render: (args) => (
    <Table {...args}>
      <TableHeader>
        <TableRow>
          <TableHead>Custom format</TableHead>
          <TableHead className="text-right">Score</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {SCORES.map(([name, score]) => (
          <TableRow key={name}>
            <TableCell>{name}</TableCell>
            <TableCell className="text-right tabular-nums">{score}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
})

export const Default = meta.story()
