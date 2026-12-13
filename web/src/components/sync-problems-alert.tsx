import { ProblemListAlert } from "@/components/problem-list-alert"
import { ALL_INSTANCES } from "@/lib/sync-outcome"

/** Why an instance did not sync, and the sync whose results tell more, if it ran. */
export type SyncProblem = { reason: string; jobId?: string }

/**
 * One alert for every instance whose latest sync, or refused start, did not sync, titled with
 * their count so no name repeats. Each line gives the one-line reason, which a status badge
 * cannot say; a line for a sync that ran links to its results, with that instance first. A
 * refused Sync all shows as one line for all instances. Shows nothing when `problems` is empty.
 */
export function SyncProblemsAlert(props: {
  problems: ReadonlyMap<string, SyncProblem>
  onDismiss: () => void
}) {
  const problems = [...props.problems].map(([name, { reason, jobId }]) => ({
    id: name,
    subject: name,
    message: reason,
    link: jobId
      ? {
          label: "Details",
          to: "/syncs/$jobId" as const,
          params: { jobId },
          search: { instance: name },
        }
      : undefined,
  }))
  const instances = problems.filter((p) => p.subject !== ALL_INSTANCES).length
  return (
    <ProblemListAlert
      title={
        instances === 0
          ? "No instances synced"
          : `${instances} ${instances === 1 ? "instance" : "instances"} did not sync`
      }
      problems={problems}
      onDismiss={props.onDismiss}
    />
  )
}
