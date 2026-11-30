import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"

import { withStoryRouter } from "@/lib/story-router"
import { NAV } from "@/navigation"
import { InstancesPage } from "@/pages/instances-page"

import { AppFrame } from "./app-frame"

const meta = {
  component: AppFrame,
  decorators: [withStoryRouter],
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
  args: { nav: NAV, currentHref: "/instances", children: <InstancesPage /> },
  // Page content and icon components cannot be edited as raw data
  argTypes: {
    children: { control: false },
    nav: { control: false },
  },
} satisfies Meta<typeof AppFrame>

export default meta
type Story = StoryObj<typeof meta>

/** The sidebar marks the page the user is on. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "Instances" })
    ).toHaveAttribute("aria-current", "page")
  },
}

const signedIn = { username: "robert", onSignOut: fn() }

/** The sidebar footer names the signed-in user and offers Sign out. */
export const SignedIn: Story = {
  args: { user: signedIn },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText("robert")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Sign out" }))
    await expect(args.user?.onSignOut).toHaveBeenCalled()
  },
}

/** While signing out, the button is disabled and shows a spinner. */
export const SigningOut: Story = {
  args: { user: { ...signedIn, signingOut: true } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Sign out" })
    ).toBeDisabled()
  },
}

/** Sign-out could not reach the server: an alert above the page says the user is still signed in. */
export const SignOutFailed: Story = {
  args: {
    user: { ...signedIn, signOutFailed: true, onDismissSignOutFailure: fn() },
  },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("still signed in")
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }))
    await expect(args.user?.onDismissSignOutFailure).toHaveBeenCalled()
  },
}
