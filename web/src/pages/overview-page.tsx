import { CircleAlert, CircleCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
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

// Sample data until the page reads sync results from the server API.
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

/** Sample page: the result of the last sync for each instance. Not yet reachable in the app. */
export function OverviewPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Overview</h1>
        <p className="text-muted-foreground">
          How the last sync went for each instance.
        </p>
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
