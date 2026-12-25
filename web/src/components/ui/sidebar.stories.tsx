import { LayoutDashboard, Server } from "lucide-react"
import { expect, waitFor } from "storybook/test"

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

/** Whether a link is inside the window; a closed sidebar moves past its edge, not hidden. */
const inWindow = (link: HTMLElement) => {
  const { left, right } = link.getBoundingClientRect()
  return left >= 0 && right > 0 && right <= window.innerWidth
}

/** The sidebar is out of view until the menu button opens it. */
export const Collapsed = meta.story({
  parameters: { open: false },
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: "Instances" })
    await expect(inWindow(link)).toBe(false)
  },
})

export const Toggled = meta.story({
  tags: ["behavior"],
  parameters: { open: false },
  play: async ({ canvas, userEvent }) => {
    const link = canvas.getByRole("link", { name: "Instances" })
    const toggle = canvas.getByRole("button", { name: "Toggle navigation" })
    await userEvent.click(toggle)
    await waitFor(() => expect(inWindow(link)).toBe(true))
    await userEvent.click(toggle)
    await waitFor(() => expect(inWindow(link)).toBe(false))
  },
})
