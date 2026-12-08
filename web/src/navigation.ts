import { LayoutDashboard, Server, Settings } from "lucide-react"

import type { NavItem } from "@/components/app-frame"

/**
 * The pages listed in the sidebar, in display order. A page joins the list when it works against
 * the server; until then it exists only in Storybook.
 */
export const NAV: NavItem[] = [
  { title: "Overview", href: "/overview", icon: LayoutDashboard },
  { title: "Instances", href: "/instances", icon: Server },
  { title: "Settings", href: "/settings", icon: Settings },
]
