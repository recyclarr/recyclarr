import type { Meta, StoryObj } from "@storybook/react-vite"

import { NAV } from "@/navigation"
import { InstancesPage } from "@/pages/instances-page"

import { AppFrame } from "./app-frame"

const meta = {
  component: AppFrame,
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
  args: { nav: NAV, currentHref: "#instances", children: <InstancesPage /> },
  // Page content and icon components cannot be edited as raw data
  argTypes: {
    children: { control: false },
    nav: { control: false },
  },
} satisfies Meta<typeof AppFrame>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
