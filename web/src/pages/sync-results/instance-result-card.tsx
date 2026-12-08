import { Link } from "@tanstack/react-router"
import { ChevronDown, ChevronRight } from "lucide-react"

import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"

import { CollapseAll, type Openness } from "./collapse-all"
import { ProblemBoxes } from "./problem-boxes"
import {
  canOpen,
  ColumnHeadings,
  ProblemChips,
  ResourceTypeRow,
  ROWS,
} from "./resource-type-row"
import { SyncResultBadge } from "./sync-result-badge"
import type { InstanceResultView } from "./sync-results-model"

/** The `Openness` key of an instance card. */
export const instanceKey = (i: InstanceResultView) => `instance:${i.name}`

const rowKey = (i: InstanceResultView, key: string) => `row:${i.name}:${key}`

/** The `Openness` keys of the instance's rows that can open. */
export const rowKeys = (i: InstanceResultView) =>
  i.resourceTypes.filter(canOpen).map((r) => rowKey(i, r.key))

/** The `Openness` keys of the instance's rows that list errors, which start open. */
export const errorRowKeys = (i: InstanceResultView) =>
  i.resourceTypes
    .filter((r) => r.problems.some((p) => p.severity === "error"))
    .map((r) => rowKey(i, r.key))

/** Problems about the whole instance and every problem of its resource types. */
const allProblems = (i: InstanceResultView) => [
  ...i.problems,
  ...i.resourceTypes.flatMap((r) => r.problems),
]

/**
 * The bar's text, result, and problem counts. In a card narrower than `@2xl` (inside `ROWS`),
 * the result and counts share a line under the text, like a row; wider, they stack on the right.
 */
function Heading(props: { instance: InstanceResultView }) {
  const { instance } = props
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5 @2xl:flex-row @2xl:gap-2">
      <span className="flex min-w-0 flex-col @2xl:flex-1">
        <span className="text-base font-medium wrap-anywhere">
          {instance.name}
        </span>
        <span className="text-muted-foreground">
          {instance.service
            ? `${instance.service} · ${instance.line}`
            : instance.line}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-1 @2xl:shrink-0 @2xl:flex-col @2xl:items-end">
        <SyncResultBadge kind={instance.kind} />
        <ProblemChips problems={allProblems(instance)} />
      </span>
    </span>
  )
}

/**
 * One instance in a sync: its name, result, a line about it, and counts of every problem inside
 * it, so a closed card still shows them. Opened, it shows problems about the whole instance,
 * then one row per resource type. The whole bar, badge included, opens and closes it; an
 * instance with nothing to show (still waiting or syncing, or never reached) is a plain bar.
 * `openness` holds which cards and rows are open, so the page's Collapse all reaches them; the
 * card's own Collapse all closes its rows when two or more can open.
 */
export function InstanceResultCard(props: {
  instance: InstanceResultView
  preview: boolean
  openness: Openness
}) {
  const { instance, openness } = props
  const content =
    instance.problems.length > 0 || instance.resourceTypes.length > 0

  if (!content) {
    return (
      <Card>
        <CardContent className={ROWS}>
          <h2 className="flex items-start gap-2 text-left">
            <span aria-hidden className="size-5 shrink-0" />
            <Heading instance={instance} />
          </h2>
        </CardContent>
      </Card>
    )
  }

  const key = instanceKey(instance)
  const open = openness.isOpen(key)
  const rows = rowKeys(instance)
  return (
    <Collapsible
      open={open}
      onOpenChange={(value) => openness.setOpen([key], value)}
      asChild
    >
      <Card>
        <CardContent className={cn(ROWS, "flex flex-col gap-3")}>
          <h2 className="-m-1 flex">
            <CollapsibleTrigger className="flex flex-1 items-start gap-2 rounded-md p-1 text-left hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
              <ChevronDown
                aria-hidden
                className={cn(
                  "mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform",
                  !open && "-rotate-90"
                )}
              />
              <Heading instance={instance} />
            </CollapsibleTrigger>
          </h2>
          <CollapsibleContent className="flex flex-col gap-3">
            <ProblemBoxes problems={instance.problems} level={3} />
            {instance.resourceTypes.length > 0 && (
              <div className={cn(ROWS, "flex flex-col border-t pt-3")}>
                <ColumnHeadings
                  action={
                    // One openable row needs no Collapse all; the row does the same
                    rows.length > 1 && (
                      <CollapseAll
                        keys={rows}
                        openness={openness}
                        size="xs"
                        label={`${instance.name} resource types`}
                      />
                    )
                  }
                />
                <ul className="flex flex-col divide-y">
                  {instance.resourceTypes.map((r) => (
                    <ResourceTypeRow
                      key={r.key}
                      resourceType={r}
                      preview={props.preview}
                      open={openness.isOpen(rowKey(instance, r.key))}
                      onOpenChange={(value) =>
                        openness.setOpen([rowKey(instance, r.key)], value)
                      }
                    />
                  ))}
                </ul>
              </div>
            )}
            <Button
              variant="link"
              size="sm"
              className="h-auto self-start p-0"
              asChild
            >
              <Link to="/instances" search={{ instance: instance.name }}>
                Go to instance <ChevronRight />
              </Link>
            </Button>
          </CollapsibleContent>
        </CardContent>
      </Card>
    </Collapsible>
  )
}
