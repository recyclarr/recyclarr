import { LayoutDashboard, Server } from "lucide-react"
import { expect } from "storybook/test"

import preview from "../../../.storybook/preview"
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
} from "./sidebar"

const meta = preview.meta({
  component: Sidebar,
  subcomponents: { SidebarProvider, SidebarTrigger, SidebarInset },
  parameters: {
    layout: "fullscreen",
    // The sidebar is fixed to the window edge, so each story gets its own frame
    docs: { story: { inline: false, height: "320px" } },
  },
  // `parameters.open` sets whether the sidebar starts open
  render: (args, { parameters }) => (
    <SidebarProvider defaultOpen={parameters.open as boolean}>
      <Sidebar {...args}>
        <SidebarHeader className="p-4 font-semibold">Recyclarr</SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive>
                    <a href="#instances" aria-current="page">
                      <Server />
                      <span>Instances</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="#overview">
                      <LayoutDashboard />
                      <span>Overview</span>
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset className="p-4">
        <SidebarTrigger />
        <p className="mt-2 text-sm">Page content</p>
      </SidebarInset>
    </SidebarProvider>
  ),
})

/** The sidebar shows its links; the current page's link is marked. */
export const Expanded = meta.story({
  parameters: { open: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Instances" })).toBeVisible()
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).toHaveAttribute("data-active", "true")
  },
})

/** The sidebar is hidden until the menu button opens it. */
export const Collapsed = meta.story({
  parameters: { open: false },
  play: async ({ canvasElement }) => {
    // Collapsed moves the sidebar past the window edge rather than hiding it
    await expect(
      canvasElement.querySelector("[data-slot=sidebar]")
    ).toHaveAttribute("data-state", "collapsed")
  },
})

export const Toggled = meta.story({
  tags: ["behavior"],
  parameters: { open: false },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const sidebar = canvasElement.querySelector("[data-slot=sidebar]")
    await userEvent.click(
      canvas.getByRole("button", { name: "Toggle navigation" })
    )
    await expect(sidebar).toHaveAttribute("data-state", "expanded")
  },
})
