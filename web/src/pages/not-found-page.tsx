import { Link } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"

/** Shown inside the app frame for an address that is not one of the app's pages. */
export function NotFoundPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Page not found" />
      <div className="flex flex-col items-start gap-4">
        <p>There is no page at this address.</p>
        <Button asChild>
          <Link to="/instances">Go to Instances</Link>
        </Button>
      </div>
    </div>
  )
}
