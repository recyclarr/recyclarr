import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  LayoutDashboard,
  Puzzle,
  RefreshCw,
  Server,
  Settings,
} from "lucide-react"

import { AppFrame, type NavItem } from "./app-frame"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./ui/card"

const NAV: NavItem[] = [
  { title: "Overview", href: "#overview", icon: LayoutDashboard },
  { title: "Instances", href: "#instances", icon: Server },
  { title: "Custom formats", href: "#custom-formats", icon: Puzzle },
  { title: "Settings", href: "#settings", icon: Settings },
]

const INSTANCES = [
  { name: "sonarr-main", service: "Sonarr v4", ok: true },
  { name: "radarr-main", service: "Radarr v5", ok: true },
  { name: "radarr-4k", service: "Radarr v5", ok: false },
]

function SamplePage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Instances</h1>
          <p className="text-muted-foreground">
            Sonarr and Radarr servers that Recyclarr syncs.
          </p>
        </div>
        <Button>
          <RefreshCw /> Sync all
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {INSTANCES.map((i) => (
          <Card key={i.name}>
            <CardHeader>
              <CardTitle>{i.name}</CardTitle>
              <CardDescription>{i.service}</CardDescription>
              <CardAction>
                {i.ok ? (
                  <Badge variant="outline">Healthy</Badge>
                ) : (
                  <Badge variant="destructive">Unreachable</Badge>
                )}
              </CardAction>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Last sync 5 minutes ago
            </CardContent>
            <CardFooter>
              <Button variant="outline" size="sm">
                <RefreshCw /> Sync now
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  )
}

const meta = {
  component: AppFrame,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component: [
          "The frame around every page. Pages render inside it and never build their own",
          "navigation. Use the viewport button in the toolbar to see the phone layout, where",
          "the sidebar opens from a menu button.",
        ].join(" "),
      },
    },
  },
  args: { nav: NAV, currentHref: "#instances", children: <SamplePage /> },
  // The docs table otherwise expands ReactNode into its full TypeScript union
  argTypes: {
    children: {
      control: false,
      table: { type: { summary: "ReactNode" } },
    },
    nav: { control: false },
  },
} satisfies Meta<typeof AppFrame>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
