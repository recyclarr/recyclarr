import { cn } from "cn"

/**
 * A placeholder shape shown while content loads. Arrange skeletons in the layout of the content
 * they replace, so the page does not jump when the data arrives.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
