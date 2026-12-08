import preview from "../../../.storybook/preview"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs"

const meta = preview.meta({
  component: Tabs,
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
})

export const Default = meta.story()
