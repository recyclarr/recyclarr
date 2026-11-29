import type { Meta, StoryObj } from "@storybook/react-vite"

import { AppFrame } from "@/components/app-frame"
import { NAV } from "@/navigation"

import { OverviewPage } from "./overview-page"

const meta = {
  component: OverviewPage,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <AppFrame nav={NAV} currentHref="#overview">
        <Story />
      </AppFrame>
    ),
  ],
} satisfies Meta<typeof OverviewPage>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
