import { Link } from "@tanstack/react-router"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"

/**
 * Shown inside the app frame for an address that is not one of the app's pages. With `instance`,
 * the address belongs to an instance that the server does not have, such as a renamed one.
 */
export function NotFoundPage(props: { instance?: string }) {
  const { instance } = props
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={instance ? "Instance not found" : "Page not found"} />
      <div className="flex flex-col items-start gap-4">
        <p className="wrap-anywhere">
          {instance
            ? `No instance named "${instance}" is configured.`
            : "There is no page at this address."}
        </p>
        <Button asChild>
          {instance ? (
            <Link to="/instances">Go to Instances</Link>
          ) : (
            <Link to="/overview">Go to Overview</Link>
          )}
        </Button>
      </div>
    </div>
  )
}
