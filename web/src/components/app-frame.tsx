import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { cn } from "cn"
import { LoaderCircle, LogOut, type LucideIcon } from "lucide-react"

import logo from "@/assets/recyclarr.svg"
import { BackLink, type BackLinkProps } from "@/components/back-link"
import { MessageAlert } from "@/components/message-alert"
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
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"

type NavPage = { title: string; href: string }

/** A sidebar item. `open` is the one item of its list the user has open, with that item's pages. */
export type NavItem = NavPage & {
  icon: LucideIcon
  open?: NavPage & { pages: NavPage[] }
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
    <div className="mb-6">
      <MessageAlert
        title="Sign-out failed"
        messages={[
          "Cannot reach the Recyclarr server, so you are still signed in. Check that the server runs, then sign out again.",
        ]}
        onDismiss={user.onDismissSignOutFailure}
      />
    </div>
  )
}

/** The logo and name, a link to the start page. On a phone, it also closes the menu. */
function Brand(props: { home: string }) {
  const { setOpenMobile } = useSidebar()
  return (
    <Link
      to={props.home}
      onClick={() => setOpenMobile(false)}
      className="-m-1 flex w-fit items-center gap-2 rounded-md p-1 font-heading text-lg font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/50 any-pointer-coarse:-my-2 any-pointer-coarse:py-2"
    >
      <img src={logo} alt="" className="size-7" />
      Recyclarr
    </Link>
  )
}

/** The sea green bar at the left edge of the current page's row. */
const CURRENT_MARKER =
  "before:absolute before:inset-y-2 before:left-0 before:z-10 before:w-1 before:rounded-full before:bg-sidebar-primary"

/** The page the user is on, or the listed page that owns it. */
type Current = { owner?: NavPage; exact: boolean }

/** A sidebar link's target. On a phone, picking it also closes the menu so the new page shows. */
function NavLink(props: {
  page: NavPage
  current: Current
  icon?: LucideIcon
  // The menu button that wraps the link passes its look and behavior on as props
  className?: string
  /** The full name on hover, for a name long enough to be cut off. */
  title?: string
}) {
  const { page, current, icon: Icon, ...button } = props
  const { setOpenMobile } = useSidebar()
  return (
    // Exact, or the router marks a section's link as the current page on every page the section
    // owns, overriding `aria-current`
    <Link
      {...button}
      to={page.href}
      activeOptions={{ exact: true }}
      aria-current={
        page !== current.owner ? undefined : current.exact ? "page" : "true"
      }
      onClick={() => setOpenMobile(false)}
    >
      {Icon && <Icon />}
      <span>{page.title}</span>
    </Link>
  )
}

/** A page of the open item. Its indent shows its depth. */
function SubItem(props: { page: NavPage; current: Current; top?: boolean }) {
  const active = props.page === props.current.owner
  return (
    <SidebarMenuSubItem className={cn(active && CURRENT_MARKER)}>
      <SidebarMenuSubButton
        asChild
        isActive={active}
        className={cn(
          "translate-x-0 not-data-active:hover:bg-muted not-data-active:hover:text-foreground data-active:font-medium data-active:text-sidebar-primary data-active:hover:text-sidebar-primary",
          props.top ? "pl-11 text-foreground" : "pl-14 text-muted-foreground"
        )}
      >
        <NavLink
          page={props.page}
          current={props.current}
          title={props.top ? props.page.title : undefined}
        />
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  )
}

function MainItem({ item, current }: { item: NavItem; current: Current }) {
  const active = item === current.owner
  return (
    <SidebarMenuItem className={cn(active && CURRENT_MARKER)}>
      <SidebarMenuButton
        asChild
        isActive={active}
        className={cn(item.open && !active && "text-foreground")}
      >
        <NavLink page={item} current={current} icon={item.icon} />
      </SidebarMenuButton>
      {item.open && (
        <SidebarMenuSub className="mx-0 translate-x-0 gap-0.5 border-l-0 px-0">
          <SubItem page={item.open} current={current} top />
          {item.open.pages.map((page) => (
            <SubItem key={page.href} page={page} current={current} />
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  )
}

/**
 * The sidebar page that owns the page at `href`: the one at that address, or else the one whose
 * address is the longest start of it, ending at a `/`.
 */
function ownerOf(nav: NavItem[], href: string) {
  return nav
    .flatMap((item): NavPage[] =>
      item.open ? [item, item.open, ...item.open.pages] : [item]
    )
    .filter((page) => href === page.href || href.startsWith(`${page.href}/`))
    .reduce<NavPage | undefined>(
      (longest, page) =>
        longest && longest.href.length >= page.href.length ? longest : page,
      undefined
    )
}

/**
 * The frame around every page: a sidebar with the main navigation, and the page content beside
 * it. Pages render inside it and never build their own navigation. The content is at most 1024
 * pixels wide, so every page shares one width and pages never set their own. Below 768 pixels
 * the sidebar hides; a top bar shows the logo and a menu button that slides the sidebar in over
 * the page.
 * The sidebar marks the item that owns the page at `currentHref`, and lists the pages of the item
 * the user has open, such as an instance, under its main item (UX rules, Navigation). The
 * Recyclarr logo, in the sidebar and in the top bar, links to `home`. With
 * `back`, a link back to the page the user came from sits above the page title. The frame also
 * shows the pop-up messages that pages send with `toast()`. With `user`, the sidebar footer shows
 * who is signed in and a Sign out button. Sidebar links switch pages through the app's router, so
 * the frame renders only inside one.
 */
export function AppFrame(props: {
  nav: NavItem[]
  home: string
  currentHref: string
  back?: BackLinkProps
  user?: SignedInUser
  children: ReactNode
}) {
  const owner = ownerOf(props.nav, props.currentHref)
  const current = { owner, exact: owner?.href === props.currentHref }
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar>
          <SidebarHeader className="p-4">
            <Brand home={props.home} />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {props.nav.map((item) => (
                    <MainItem key={item.href} item={item} current={current} />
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
            {/* A 44px tap target; the negative margin lines the icon up with the page content */}
            <SidebarTrigger className="-ml-2 size-(--control) any-pointer-coarse:-ml-2.5 [&_svg:not([class*='size-'])]:size-6" />
            <Brand home={props.home} />
          </header>
          <div className="flex-1 px-4 py-6 md:px-8">
            {/* One width for every page, so the page header ends at the same place on each */}
            <div className="max-w-5xl">
              {props.user?.signOutFailed && (
                <SignOutFailedAlert user={props.user} />
              )}
              {props.back && (
                <div className="mb-2">
                  <BackLink {...props.back} />
                </div>
              )}
              {props.children}
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
      <Toaster />
    </TooltipProvider>
  )
}
