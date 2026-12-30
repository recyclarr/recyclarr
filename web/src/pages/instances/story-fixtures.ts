// What only the Instances page's stories use

import type { within } from "storybook/test"

/** The general problem of a sync request that names an instance left out of syncs. */
export const LEFT_OUT_PROBLEM = {
  field: "instances",
  code: "instanceLeftOut",
  detail:
    "Instance radarr-main is left out of syncs until its errors are fixed.",
  links: [],
  data: { instance: "radarr-main" },
}

export type Queries = ReturnType<typeof within>
