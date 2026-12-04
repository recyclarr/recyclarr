import type { ReactNode } from "react"

/**
 * The top of every page inside `AppFrame`: the page title (`h1`), the page's main actions on the
 * right, and a thin line that separates both from the content. On narrow screens the actions wrap
 * below the title. Add a `description` only when the title alone does not say what the page
 * covers; never repeat the title in it. `children` go under the title, above the line; use it
 * only for `PageStats`.
 */
export function PageHeader(props: {
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-4 border-b pb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold">{props.title}</h1>
          {props.description && (
            <p className="text-muted-foreground">{props.description}</p>
          )}
        </div>
        {props.actions && (
          <div className="flex flex-wrap gap-2">{props.actions}</div>
        )}
      </div>
      {props.children}
    </header>
  )
}
