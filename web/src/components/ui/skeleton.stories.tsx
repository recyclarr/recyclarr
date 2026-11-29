import type { Meta, StoryObj } from "@storybook/react-vite"

import { Card, CardContent, CardHeader } from "./card"
import { Skeleton } from "./skeleton"

const meta = {
  component: Skeleton,
  parameters: {
    docs: {
      description: {
        component: [
          "A placeholder shape shown while content loads. Arrange skeletons in the layout of the",
          "content they replace, so the page does not jump when the data arrives.",
        ].join(" "),
      },
    },
  },
} satisfies Meta<typeof Skeleton>

export default meta
type Story = StoryObj<typeof meta>

export const LoadingCard: Story = {
  render: () => (
    <Card className="max-w-sm">
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-20" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-4 w-48" />
      </CardContent>
    </Card>
  ),
}
