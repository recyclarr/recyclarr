import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import {
  CircleAlert,
  LoaderCircle,
  LogOut,
  X,
  type LucideIcon,
} from "lucide-react"

import logo from "@/assets/recyclarr.png"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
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

/** The signed-in user, shown in the sidebar footer with a Sign out button. */
export type SignedInUser = {
  username: string
  onSignOut: () => void
  signingOut?: boolean
  /** Sign-out failed: the user is still signed in, and an alert above the page says so. */
  signOutFailed?: boolean
  onDismissSignOutFailure?: () => void
}

function UserFooter({ user }: { user: SignedInUser }) {
  return (
    <SidebarFooter className="gap-2 p-4">
      <p className="text-sm text-muted-foreground">
        Signed in as{" "}
        <span className="font-medium text-foreground">{user.username}</span>
      </p>
      <Button
        variant="outline"
        size="sm"
        disabled={user.signingOut}
        onClick={user.onSignOut}
      >
        {user.signingOut ? (
          <LoaderCircle className="animate-spin" />
        ) : (
          <LogOut />
        )}
        Sign out
      </Button>
    </SidebarFooter>
  )
}

function SignOutFailedAlert({ user }: { user: SignedInUser }) {
  return (
    <Alert variant="destructive" className="mb-6">
      <CircleAlert />
      <AlertTitle>Sign-out failed</AlertTitle>
      <AlertDescription>
        Cannot reach the Recyclarr server, so you are still signed in. Check
        that the server runs, then sign out again.
      </AlertDescription>
      <AlertAction>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          onClick={user.onDismissSignOutFailure}
        >
          <X />
        </Button>
      </AlertAction>
    </Alert>
  )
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
 * it. Pages render inside it and never build their own navigation. Below 768 pixels the sidebar
 * hides; a top bar shows the logo and a menu button that slides the sidebar in over the page.
 * The frame also shows the pop-up messages that pages send with `toast()`. With `user`, the
 * sidebar footer shows who is signed in and a Sign out button. Sidebar links switch pages
 * through the app's router, so the frame renders only inside one.
 */
export function AppFrame(props: {
  nav: NavItem[]
  currentHref: string
  user?: SignedInUser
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
                        <Link
                          to={item.href}
                          aria-current={
                            item.href === props.currentHref ? "page" : undefined
                          }
                        >
                          <item.icon />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          {props.user && <UserFooter user={props.user} />}
        </Sidebar>
        {/* min-w-0 lets wide content, such as a table, scroll in its own container instead of
            widening the page */}
        <SidebarInset className="min-w-0">
          <header className="flex h-14 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger />
            <Brand />
          </header>
          <div className="flex-1 px-4 py-6 md:px-8">
            {props.user?.signOutFailed && (
              <SignOutFailedAlert user={props.user} />
            )}
            {props.children}
          </div>
        </SidebarInset>
      </SidebarProvider>
      <Toaster />
    </TooltipProvider>
  )
}
