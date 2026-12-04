import preview from "../../../.storybook/preview"
import { Card, CardContent, CardHeader } from "./card"
import { Skeleton } from "./skeleton"

const meta = preview.meta({
  component: Skeleton,
})

export const LoadingCard = meta.story({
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
})
