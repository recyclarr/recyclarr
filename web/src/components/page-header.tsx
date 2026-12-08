import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import { Badge } from "./ui/badge"

/**
 * The top of every page inside `AppFrame`: the page title (`h1`), the page's main actions on the
 * right, and a thin line that separates both from the content. On narrow screens the actions wrap
 * below the title. Add a `description` only when the title alone does not say what the page
 * covers; never repeat the title in it. `label` is a quiet gray tag beside the title for a mode
 * that changes how to read the whole page, such as a preview sync; never a status, which belongs
 * in `PageStats`. `children` go under the title, above the line; use it only for `PageStats`.
 */
export function PageHeader(props: {
  title: string
  description?: string
  label?: { text: string; icon: LucideIcon }
  actions?: ReactNode
  children?: ReactNode
}) {
  const { label } = props
  return (
    <header className="flex flex-col gap-4 border-b pb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-heading text-2xl font-semibold">
              {props.title}
            </h1>
            {label && (
              <Badge variant="outline">
                <label.icon aria-hidden />
                {label.text}
              </Badge>
            )}
          </div>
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
