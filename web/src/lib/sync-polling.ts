// How pages keep syncs current without a reload. Every page that shows syncs uses one pace.

/** How often a page reloads what it shows while a sync it shows waits or runs. */
export const POLL_SYNCING_MS = 1000

/** How often a page reloads otherwise, so syncs started elsewhere still show. */
export const POLL_IDLE_MS = 5000

/** Whether a sync job waits or runs; its results exist only once it ends. */
export const isJobActive = (job: { status: string }) =>
  job.status === "Pending" || job.status === "Running"
