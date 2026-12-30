import { History, LayoutDashboard, Server, Settings } from "lucide-react"

import type { NavItem } from "@/components/app-frame"

/** The app's start page: where `/`, sign-in, and the Recyclarr logo lead. */
export const HOME = "/overview"

/**
 * The pages listed in the sidebar, in display order. A page joins the list when it works against
 * the server; until then it exists only in Storybook.
 */
export const NAV: NavItem[] = [
  { title: "Overview", href: "/overview", icon: LayoutDashboard },
  { title: "Instances", href: "/instances", icon: Server },
  { title: "Sync history", href: "/syncs", icon: History },
  { title: "Settings", href: "/settings", icon: Settings },
]

/** The pages of one instance, in display order. `path` is the last part of the page's address. */
const INSTANCE_PAGES = [
  { title: "General", path: "general" },
  { title: "Quality Profiles", path: "quality-profiles" },
  { title: "Custom Formats", path: "custom-formats" },
  { title: "Quality Sizes", path: "quality-sizes" },
  { title: "Media Management", path: "media-management" },
] as const

export type InstancePagePath = (typeof INSTANCE_PAGES)[number]["path"]

/** The address of an instance's own page, or of one of the pages below it. */
export function instanceHref(instance: string, page?: InstancePagePath) {
  const href = `/instances/${encodeURIComponent(instance)}`
  return page ? `${href}/${page}` : href
}

/** The address of a profile's page. Profiles that share a name share it too; syncs skip those. */
export const profileHref = (instance: string, profile: string) =>
  `${instanceHref(instance, "quality-profiles")}/${encodeURIComponent(profile)}`

/** An instance's configuration pages with their addresses, in display order. */
export const instancePages = (instance: string) =>
  INSTANCE_PAGES.map((page) => ({
    ...page,
    href: instanceHref(instance, page.path),
  }))

/** The router leaves some characters of a path readable; the sidebar's addresses encode them all. */
const encoded = (pathname: string) =>
  pathname
    .split("/")
    .map((part) => encodeURIComponent(decodeURIComponent(part)))
    .join("/")

/** The sidebar for the page at `pathname`, and that page's address as the sidebar writes it. */
export function sidebarAt(pathname: string) {
  const href = encoded(pathname)
  const open = /^\/instances\/([^/]+)/.exec(href)?.[1]
  const nav = open ? navWithInstance(decodeURIComponent(open)) : NAV
  const listed = nav
    .flatMap((item) =>
      item.open ? [item, item.open, ...item.open.pages] : [item]
    )
    .some((page) => page.href === href)
  return { nav, href, listed }
}

/** The sidebar while an instance is open: its pages are listed under Instances. */
export function navWithInstance(instance: string): NavItem[] {
  const open = {
    title: instance,
    href: instanceHref(instance),
    pages: instancePages(instance),
  }
  return NAV.map((item) =>
    item.href === "/instances" ? { ...item, open } : item
  )
}
