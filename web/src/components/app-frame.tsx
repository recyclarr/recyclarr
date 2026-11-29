import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import logo from "@/assets/recyclarr.png"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"

export type NavItem = {
  title: string
  href: string
  icon: LucideIcon
}

function Brand() {
  return (
    <span className="flex items-center gap-2 font-heading text-lg font-semibold">
      <img src={logo} alt="" className="size-7" />
      Recyclarr
    </span>
  )
}

/**
 * The frame around every page: a sidebar with the main navigation, and the page content beside
 * it. Below 768 pixels the sidebar hides; a top bar shows the logo and a menu button that slides
 * the sidebar in over the page. The frame also shows the pop-up messages that pages send with
 * `toast()`.
 */
export function AppFrame(props: {
  nav: NavItem[]
  currentHref: string
  children: ReactNode
}) {
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar>
          <SidebarHeader className="p-4">
            <Brand />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {props.nav.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={item.href === props.currentHref}
                      >
                        <a
                          href={item.href}
                          aria-current={
                            item.href === props.currentHref ? "page" : undefined
                          }
                        >
                          <item.icon />
                          <span>{item.title}</span>
                        </a>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        {/* min-w-0 lets wide content, such as a table, scroll in its own container instead of
            widening the page */}
        <SidebarInset className="min-w-0">
          <header className="flex h-14 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger />
            <Brand />
          </header>
          <div className="flex-1 px-4 py-6 md:px-8">{props.children}</div>
        </SidebarInset>
      </SidebarProvider>
      <Toaster />
    </TooltipProvider>
  )
}
