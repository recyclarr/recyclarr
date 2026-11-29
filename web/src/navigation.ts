import { LayoutDashboard, Puzzle, Server, Settings } from "lucide-react"

import type { NavItem } from "@/components/app-frame"

/** The pages listed in the sidebar, in display order. */
export const NAV: NavItem[] = [
  { title: "Overview", href: "#overview", icon: LayoutDashboard },
  { title: "Instances", href: "#instances", icon: Server },
  { title: "Custom formats", href: "#custom-formats", icon: Puzzle },
  { title: "Settings", href: "#settings", icon: Settings },
]
