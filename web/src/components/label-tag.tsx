import { Eye, Lock, type LucideIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"

/** What a `LabelTag` shows: a short word and the icon before it. */
export type Label = { text: string; icon: LucideIcon }

/** Marks a preview sync, which computes changes without applying them. */
export const PREVIEW_LABEL: Label = { text: "Preview", icon: Eye }

/** Marks an instance from a YAML file, which only the file can change. */
export const YAML_LABEL: Label = { text: "YAML", icon: Lock }

/**
 * A quiet gray tag that labels a mode or a property of an item, such as a preview sync, a disabled
 * instance, or an instance from a YAML file. It is never a status; statuses use `StatusBadge`. Use
 * one shared label, such as `PREVIEW_LABEL`, wherever the same mode appears, so it reads the same
 * on every page.
 */
export function LabelTag(props: { label: Label }) {
  const { label } = props
  return (
    <Badge variant="outline">
      <label.icon aria-hidden />
      {label.text}
    </Badge>
  )
}
