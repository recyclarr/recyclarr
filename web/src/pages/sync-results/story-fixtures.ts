// The page's views of the sample syncs and fake server answers only the sync results stories use

import { http, HttpResponse } from "msw"

import type { ResourceTypeKey } from "@/lib/resource-types"
import { finishedJob, PARTIAL_RESULTS, RUNNING_JOB } from "@/lib/sample-syncs"
import {
  answering,
  never,
  problem,
  SYNC_JOB,
  SYNC_RESULTS,
} from "@/lib/story-api"

import { finishedView } from "./sync-results-model"

/** The page's view of the instance `name` in `results`, for the stories of its parts. */
export function instanceView(
  name: string,
  results = PARTIAL_RESULTS,
  job = finishedJob(results)
) {
  const found = finishedView(job, results).instances.find(
    (i) => i.name === name
  )
  if (!found) throw new Error(`No sample instance named ${name}`)
  return found
}

/** The page's view of the resource type `key` of the instance `name`. */
export function resourceTypeView(name: string, key: ResourceTypeKey) {
  const found = instanceView(name).resourceTypes.find((r) => r.key === key)
  if (!found) throw new Error(`${name} has no sample ${key}`)
  return found
}

/** The sync runs at the first job request and has finished with `PARTIAL_RESULTS` by the next. */
export const runningThenFinished = answering(
  http.get(SYNC_JOB, () => HttpResponse.json(RUNNING_JOB), { once: true }),
  http.get(SYNC_JOB, () => HttpResponse.json(finishedJob(PARTIAL_RESULTS))),
  http.get(SYNC_RESULTS, () => HttpResponse.json(PARTIAL_RESULTS))
)

/** The job request never answers. */
export const loadingJob = answering(http.get(SYNC_JOB, never))

/** The server does not have the job. */
export const jobGone = answering(
  http.get(SYNC_JOB, () => problem(404, { title: "Not Found", problems: [] }))
)

/** A reverse proxy answers the job request with its own HTML 404 page. */
export const jobAnsweredByProxy = answering(
  http.get(SYNC_JOB, () =>
    HttpResponse.html("<html><body>404 Not Found</body></html>", {
      status: 404,
    })
  )
)

/** The job request cannot reach the server once; Try again then loads the sync. */
export const jobUnreachableOnce = answering(
  http.get(SYNC_JOB, () => HttpResponse.error(), { once: true })
)

/** The job finished, but its results request fails once with a server error. */
export const resultsFailOnce = answering(
  http.get(
    SYNC_RESULTS,
    () => problem(500, { title: "Server Error", problems: [] }),
    { once: true }
  )
)
