import type { Meta, StoryObj } from "@storybook/react-vite"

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

const meta = {
  component: Table,
  parameters: {
    docs: {
      description: {
        component: [
          "Shows rows of data with the same columns. Right-align number columns and use",
          "`tabular-nums` so digits line up. Put the table inside a `Card` on pages.",
        ].join(" "),
      },
    },
  },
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
} satisfies Meta<typeof Table>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
