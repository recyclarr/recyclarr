import type { ComponentProps, ReactNode } from "react"
import { createLink } from "@tanstack/react-router"
import { ChevronRight, ExternalLink } from "lucide-react"

import { cn } from "cn"

import { SearchMatch } from "./search-match"

/**
 * What a row shows: an optional icon, the name on one line (ending in an ellipsis when too long,
 * the full name on hover), `status` badges right after the name, and an optional second `line`
 * with what the user checks in that list, which wraps rather than hide anything.
 */
export type ListRowContent = {
  icon?: ReactNode
  name: string
  status?: ReactNode
  line?: ReactNode
  /** The ID of the name, for a control that the name labels. */
  nameId?: string
  /** What the user searched the list for, highlighted in the name. */
  search?: string
}

/** The tinted surface of a page's top-level rows (UX rules, Lists). */
export const ROW_SURFACE = "rounded-lg bg-muted/60"

/** The hover and keyboard focus of a row the user can click. */
export const ROW_INTERACTIVE =
  "outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"

/** The icon, name, status, and line of a row, without its surface. */
export function RowContent(props: ListRowContent) {
  return (
    <>
      {props.icon}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span
            id={props.nameId}
            title={props.name}
            className="min-w-0 truncate font-semibold"
          >
            <SearchMatch text={props.name} term={props.search} />
          </span>
          {props.status}
        </span>
        {props.line && (
          <span className="text-sm wrap-anywhere text-muted-foreground">
            {props.line}
          </span>
        )}
      </span>
    </>
  )
}

/** A marker at the row's end that keeps rows with and without a chevron one shape. */
function RowEnd(props: { icon?: "chevron" | "external" }) {
  if (props.icon === "chevron") {
    return (
      <ChevronRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    )
  }
  if (props.icon === "external") {
    return (
      <>
        <ExternalLink
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="sr-only">(opens in a new tab)</span>
      </>
    )
  }
  return <span aria-hidden className="size-4 shrink-0" />
}

/**
 * One row of a page's top-level list, on a tinted surface (UX rules, Lists). Render it inside a
 * `RowList` item. A row that opens its item is a `ListRowLink` instead; this one only shows its
 * item. `control`, such as a toggle group for a setting, sits under the text in a narrow row and
 * beside it in a wider one, never on a line the text wraps around. `aligned` adds the empty space
 * of a link's chevron, so the row lines up with linked rows in the same list.
 */
export function ListRow(
  props: ListRowContent & { control?: ReactNode; aligned?: boolean }
) {
  return (
    <div className="@container">
      <div
        className={cn(
          ROW_SURFACE,
          "flex flex-col gap-3 p-4 @lg:flex-row @lg:items-center"
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <RowContent {...props} />
          {props.aligned && <RowEnd />}
        </div>
        {props.control}
      </div>
    </div>
  )
}

/**
 * A row that is a link: the whole row opens its item and ends in a chevron. With `external`, it
 * opens another site in a new tab and ends in an external link icon. Use `ListRowLink` for pages
 * of the app.
 */
export function ListRowAnchor({
  icon,
  name,
  status,
  line,
  search,
  external,
  className,
  ...anchor
}: ListRowContent & { external?: boolean } & ComponentProps<"a">) {
  return (
    <a
      {...anchor}
      {...(external && { target: "_blank", rel: "noreferrer" })}
      className={cn(
        ROW_SURFACE,
        ROW_INTERACTIVE,
        "flex items-center gap-3 p-4",
        className
      )}
    >
      <RowContent {...{ icon, name, status, line, search }} />
      <RowEnd icon={external ? "external" : "chevron"} />
    </a>
  )
}

/** `ListRowAnchor` that goes to a page of the app, with the router's `to`, `params`, and `search`. */
export const ListRowLink = createLink(ListRowAnchor)

/** A row that opens its item in a side panel over the page: `ListRowLink`'s look, as a button. */
export function ListRowButton({
  icon,
  name,
  status,
  line,
  search,
  className,
  ...button
}: ListRowContent & Omit<ComponentProps<"button">, "name">) {
  return (
    <button
      type="button"
      {...button}
      className={cn(
        ROW_SURFACE,
        ROW_INTERACTIVE,
        "flex w-full items-center gap-3 p-4 text-left",
        className
      )}
    >
      <RowContent {...{ icon, name, status, line, search }} />
      <RowEnd icon="chevron" />
    </button>
  )
}

/** The list of a page's top-level rows, with space between them; `label` names it. */
export function RowList(props: { label?: string; children: ReactNode }) {
  return (
    <ul aria-label={props.label} className="flex flex-col gap-2">
      {props.children}
    </ul>
  )
}
