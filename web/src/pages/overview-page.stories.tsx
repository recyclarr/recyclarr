import { LayoutDashboard } from "lucide-react"

import { AppFrame, type NavItem } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { NAV } from "@/navigation"

import preview from "../../.storybook/preview"
import { OverviewPage } from "./overview-page"

// The app's sidebar lists only working pages; this page shows where it will sit
const NAV_WITH_OVERVIEW: NavItem[] = [
  { title: "Overview", href: "/overview", icon: LayoutDashboard },
  ...NAV,
]

const meta = preview.meta({
  component: OverviewPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <AppFrame nav={NAV_WITH_OVERVIEW} currentHref="/overview">
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

export const Default = meta.story()
