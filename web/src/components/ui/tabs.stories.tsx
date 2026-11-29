import type { Meta, StoryObj } from "@storybook/react-vite"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs"

const meta = {
  component: Tabs,
  parameters: {
    docs: {
      description: {
        component: [
          "Switches between views of the same kind of data, such as one quality profile at a",
          "time. Do not use tabs for page navigation.",
        ].join(" "),
      },
    },
  },
  args: { defaultValue: "hd" },
  render: (args) => (
    <Tabs {...args}>
      <TabsList>
        <TabsTrigger value="hd">HD Bluray + WEB</TabsTrigger>
        <TabsTrigger value="uhd">UHD Bluray + WEB</TabsTrigger>
      </TabsList>
      <TabsContent value="hd" className="pt-2 text-sm">
        Scores for HD Bluray + WEB.
      </TabsContent>
      <TabsContent value="uhd" className="pt-2 text-sm">
        Scores for UHD Bluray + WEB.
      </TabsContent>
    </Tabs>
  ),
} satisfies Meta<typeof Tabs>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
