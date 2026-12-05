import { AppFrame } from "@/components/app-frame"
import { withStoryRouter } from "@/lib/story-router"
import { NAV } from "@/navigation"

import preview from "../../../.storybook/preview"
import {
  finishedJob,
  INTERRUPTED_JOB,
  INTERRUPTED_RESULTS,
  JOB_ID,
  jobGone,
  jobUnreachableOnce,
  loadingJob,
  NOTHING_CHANGED_RESULTS,
  PARTIAL_RESULTS,
  resultsFailOnce,
  RUNNING_JOB,
  serving,
  SKIPPED_JOB,
  WAITING_JOB,
} from "./story-fixtures"
import { SyncResultsPage } from "./sync-results-page"

const meta = preview.meta({
  component: SyncResultsPage,
  parameters: { layout: "fullscreen" },
  args: { jobId: JOB_ID },
  beforeEach: serving(finishedJob(PARTIAL_RESULTS), PARTIAL_RESULTS),
  decorators: [
    (Story) => (
      // No sidebar item is marked on this page
      <AppFrame nav={NAV} currentHref={`/syncs/${JOB_ID}`}>
        <Story />
      </AppFrame>
    ),
    withStoryRouter,
  ],
})

/**
 * A finished scheduled sync of five instances. Instances that need a look come first and start
 * open, and so does every resource type with errors.
 */
export const Default = meta.story()

/** Placeholder cards while the sync loads. */
export const Loading = meta.story({ beforeEach: loadingJob })

/** The sync cannot load: the reason and Try again. */
export const LoadFailed = meta.story({ beforeEach: jobUnreachableOnce })

/** The server no longer has the sync, or the address names none. */
export const NotFound = meta.story({ beforeEach: jobGone })

/** A scheduled sync that did not run, with a link to the sync that was running. */
export const Skipped = meta.story({ beforeEach: serving(SKIPPED_JOB) })

/** The sync finished, but its results cannot load. */
export const ResultsUnreadable = meta.story({ beforeEach: resultsFailOnce })

/** The sync waits behind another one. */
export const Waiting = meta.story({ beforeEach: serving(WAITING_JOB) })

/** The sync runs: each instance shows whether it waits, syncs, or finished. */
export const Running = meta.story({ beforeEach: serving(RUNNING_JOB) })

/** Opened from one instance: that instance comes first and starts open. */
export const FocusedInstance = meta.story({ args: { focus: "sonarr-main" } })

/** A preview sync: a banner says nothing changed, and changes read as what it would do. */
export const Preview = meta.story({
  beforeEach: serving(
    finishedJob(PARTIAL_RESULTS, { preview: true }),
    PARTIAL_RESULTS
  ),
})

/**
 * The server stopped during the sync: an alert gives the error reference, the instance it was
 * syncing failed, and the one it never reached is skipped.
 */
export const Interrupted = meta.story({
  beforeEach: serving(INTERRUPTED_JOB, INTERRUPTED_RESULTS),
})

/** Every instance succeeded with nothing to change, so all start closed. */
export const NothingChanged = meta.story({
  beforeEach: serving(
    finishedJob(NOTHING_CHANGED_RESULTS),
    NOTHING_CHANGED_RESULTS
  ),
})
