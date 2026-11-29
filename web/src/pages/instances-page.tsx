import { CircleAlert, CircleCheck, RefreshCw } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

// Sample data until the page reads from the server API.
const INSTANCES = [
  { name: "sonarr-main", service: "Sonarr v4", healthy: true },
  { name: "radarr-main", service: "Radarr v5", healthy: true },
  { name: "radarr-4k", service: "Radarr v5", healthy: false },
]

const LAST_SYNC = [
  ["sonarr-main", "Custom formats", "Synced", "12 updated"],
  ["sonarr-main", "Quality profiles", "Synced", "2 updated"],
  ["radarr-4k", "Custom formats", "Failed", "Connection refused"],
  ["radarr-4k", "Quality profiles", "Skipped", "Custom formats failed"],
  ["radarr-main", "Media naming", "Synced", "No changes"],
] as const

function ResultBadge({ result }: { result: string }) {
  if (result === "Synced") {
    return (
      <Badge>
        <CircleCheck /> Synced
      </Badge>
    )
  }
  if (result === "Failed") {
    return (
      <Badge variant="destructive">
        <CircleAlert /> Failed
      </Badge>
    )
  }
  return <Badge variant="secondary">{result}</Badge>
}

/** Sample page for REC-207: shows the theme, catalog components, and UX rules together. */
export function InstancesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">Instances</h1>
          <p className="text-muted-foreground">
            Sonarr and Radarr servers that Recyclarr syncs.
          </p>
        </div>
        <Button>
          <RefreshCw /> Sync all
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {INSTANCES.map((i) => (
          <Card key={i.name}>
            <CardHeader>
              <CardTitle>{i.name}</CardTitle>
              <CardDescription>{i.service}</CardDescription>
              <CardAction>
                {i.healthy ? (
                  <Badge variant="outline">Healthy</Badge>
                ) : (
                  <Badge variant="destructive">Unreachable</Badge>
                )}
              </CardAction>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Last sync 5 minutes ago
            </CardContent>
            <CardFooter>
              <Button variant="outline" size="sm">
                <RefreshCw /> Sync now
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Last sync</CardTitle>
          <CardDescription>Today at 14:02</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Instance</TableHead>
                <TableHead>Step</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {LAST_SYNC.map(([instance, step, result, details]) => (
                <TableRow key={instance + step}>
                  <TableCell className="font-medium">{instance}</TableCell>
                  <TableCell>{step}</TableCell>
                  <TableCell>
                    <ResultBadge result={result} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {details}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
