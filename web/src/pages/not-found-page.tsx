import { Link } from "@tanstack/react-router"

import { Button } from "@/components/ui/button"

/** Shown inside the app frame for an address that is not one of the app's pages. */
export function NotFoundPage() {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="font-heading text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">There is no page at this address.</p>
      <Button asChild>
        <Link to="/instances">Go to Instances</Link>
      </Button>
    </div>
  )
}
