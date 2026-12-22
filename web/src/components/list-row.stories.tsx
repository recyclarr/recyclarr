import { BookOpen } from "lucide-react"
import { expect } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"

import preview from "../../.storybook/preview"
import { InstanceStatusBadge } from "./instance-status-badge"
import {
  ListRow,
  ListRowAnchor,
  ListRowButton,
  ListRowLink,
  RowList,
} from "./list-row"
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group"

const meta = preview.meta({
  component: ListRow,
  decorators: [withStoryRouter],
  args: {
    name: "radarr-4k",
    status: <InstanceStatusBadge kind="error" />,
    line: "Radarr · Last sync 2 days ago",
  },
  argTypes: {
    status: { control: false },
    icon: { control: false },
    control: { control: false },
  },
})

/** Rows that open their item link there and end in a chevron; a row without details does not. */
export const Default = meta.story({
  render: () => (
    <RowList label="Instances">
      <li>
        <ListRowLink
          to="/instances"
          name="radarr-4k"
          status={<InstanceStatusBadge kind="error" />}
          line="Radarr · Last sync 2 days ago"
        />
      </li>
      <li>
        <ListRow
          name="sonarr-new"
          status={<InstanceStatusBadge kind="never" />}
          line="Sonarr"
          aligned
        />
      </li>
    </RowList>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: /radarr-4k/ })).toBeVisible()
  },
})

/** A long name stays on one line and ends in an ellipsis; hovering shows it in full. */
export const LongName = meta.story({
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  args: {
    name: "sonarr-anime-1080p-living-room-media-server-primary-library-0001",
  },
  play: async ({ canvas }) => {
    const name = canvas.getByTitle(/^sonarr-anime-1080p/)
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth)
  },
})

/** A setting: its control sits beside the text, or under it in a narrow row. */
export const WithControl = meta.story({
  args: {
    name: "Theme",
    nameId: "theme",
    status: undefined,
    line: "System follows your device, which is set to dark now.",
    control: (
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-labelledby="theme"
        defaultValue="dark"
      >
        <ToggleGroupItem value="light">Light</ToggleGroupItem>
        <ToggleGroupItem value="dark">Dark</ToggleGroupItem>
        <ToggleGroupItem value="system">System</ToggleGroupItem>
      </ToggleGroup>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: "Dark" })).toBeChecked()
  },
})

/** A row that opens a side panel looks like one that opens a page. */
export const OpensPanel = meta.story({
  args: { name: "Unwanted Formats", status: undefined, line: "3 profiles" },
  render: ({ name, line }) => <ListRowButton name={name} line={line} />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /Unwanted Formats/ })
    ).toBeVisible()
  },
})

/** A link to another site opens in a new tab and ends in an external link icon. */
export const External = meta.story({
  render: () => (
    <ListRowAnchor
      href="https://recyclarr.dev/"
      external
      icon={<BookOpen className="size-5 shrink-0 text-muted-foreground" />}
      name="Documentation"
    />
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: /Documentation/ })
    ).toHaveAttribute("target", "_blank")
  },
})
