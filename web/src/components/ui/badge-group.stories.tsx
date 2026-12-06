import {
  CircleAlert,
  Info,
  Minus,
  Pencil,
  Plus,
  TriangleAlert,
} from "lucide-react"

import preview from "../../../.storybook/preview"
import { Badge } from "./badge"
import { BadgeGroup } from "./badge-group"

const problems = (
  <>
    <Badge variant="destructive" aria-label="1 error">
      <CircleAlert /> 1
    </Badge>
    <Badge variant="warning" aria-label="2 warnings">
      <TriangleAlert /> 2
    </Badge>
    <Badge variant="secondary" aria-label="3 notes">
      <Info /> 3
    </Badge>
  </>
)

const changes = (
  <>
    <Badge variant="outline" aria-label="6 created">
      <Plus /> 6
    </Badge>
    <Badge variant="outline" aria-label="3 updated">
      <Pencil /> 3
    </Badge>
    <Badge variant="outline" aria-label="1 deleted">
      <Minus /> 1
    </Badge>
  </>
)

const meta = preview.meta({
  component: BadgeGroup,
  args: { children: problems },
})

/** Tinted badges, such as problem counts: each keeps its color, with a line between. */
export const Tinted = meta.story()

/** Outlined badges, such as change counts: neighbors share one border. */
export const Outlined = meta.story({ args: { children: changes } })
