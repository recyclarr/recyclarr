import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { Accessibility, type Draggable } from "@dnd-kit/dom"
import {
  DragDropProvider,
  DragOverlay,
  useDroppable,
  type DragOverEvent,
} from "@dnd-kit/react"
import { useSortable } from "@dnd-kit/react/sortable"
import { cn } from "cn"
import { EllipsisVertical, GripVertical, TriangleAlert } from "lucide-react"

import { Button } from "./button"
import { Checkbox } from "./checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu"
import { Input } from "./input"
import {
  createGroup,
  locate,
  moveTo,
  nameError,
  rename,
  setEnabled,
  splitGroup,
  type Place,
  type SortableEntry,
  type SortableMember,
} from "./sortable-group-items"

export type { SortableEntry, SortableMember } from "./sortable-group-items"

const TOP_LEVEL = "top-level"
const LIST_END = "list-end"
const headerId = (groupId: string) => `header:${groupId}`
const endId = (groupId: string) => `end:${groupId}`

// Groups never nest, so a group drops only between top-level items
const ACCEPT_ALL = ["item", "group"]
const ACCEPT_ITEMS = ["item"]
const ACCEPT_GROUPS = ["group"]

// 44 pixels on touch screens (UX rules, Links and buttons)
const CONTROL = "text-muted-foreground any-pointer-coarse:size-11"

type Operation = DragOverEvent["operation"]

const nameOf = (item: { data?: { name?: unknown } } | null) =>
  typeof item?.data?.name === "string" ? item.data.name : undefined

const ACCESSIBILITY_OPTIONS = {
  screenReaderInstructions: {
    draggable:
      "Press Space to pick up, the arrow keys to move, Space to drop, or Escape to cancel.",
  },
  announcements: {
    dragstart: ({ operation }: { operation: { source: Draggable | null } }) =>
      `Picked up ${nameOf(operation.source)}`,
    dragover: ({ operation }: { operation: Operation }) => {
      const target = nameOf(operation.target)
      return target && operation.target?.id !== operation.source?.id
        ? `Over ${target}`
        : undefined
    },
    dragend: (event: { operation: Operation; canceled: boolean }) =>
      `${event.canceled ? "Canceled" : "Dropped"} ${nameOf(event.operation.source)}`,
  },
}

/** Every drop target from top to bottom, which tells whether a drag went up or down. */
function targetOrder(items: SortableEntry[]) {
  return items.flatMap((entry) =>
    entry.members
      ? [
          entry.id,
          headerId(entry.id),
          ...entry.members.map((m) => m.id),
          endId(entry.id),
        ]
      : [entry.id]
  )
}

/** The gap a drop would fill now, or undefined when dropping changes nothing. */
function dropPlace(
  items: SortableEntry[],
  operation: Operation,
  pointerY = operation.position.current.y
): Place | undefined {
  const { source, target } = operation
  if (!source || !target || source.id === target.id) return undefined

  const place = targetPlace(items, operation, String(target.id), pointerY)
  if (!place) return undefined
  return moveTo(items, String(source.id), place) === items ? undefined : place
}

function targetPlace(
  items: SortableEntry[],
  { source, target, activatorEvent }: Operation,
  targetId: string,
  pointerY: number
): Place | undefined {
  if (targetId === LIST_END) return { index: items.length }

  // The pointer picks the half of the row it is over. The keyboard jumps from row to row, so it
  // lands past the row it jumped to.
  const order = targetOrder(items)
  const after =
    activatorEvent instanceof KeyboardEvent
      ? order.indexOf(String(source?.id)) < order.indexOf(targetId)
      : pointerY > (target?.shape?.center.y ?? 0)

  const group = items.findIndex((entry) => headerId(entry.id) === targetId)
  if (group >= 0) {
    return after ? { groupId: items[group].id, index: 0 } : { index: group }
  }
  const ended = items.findIndex((entry) => endId(entry.id) === targetId)
  if (ended >= 0) {
    const { id, members = [] } = items[ended]
    return after ? { index: ended + 1 } : { groupId: id, index: members.length }
  }
  const at = locate(items, targetId)
  return at && { groupId: at.groupId, index: at.index + (after ? 1 : 0) }
}

/** The line that shows where a drop lands, above or below a row. */
type DropLine = "above" | "below" | undefined

function dropLine(
  place: Place | undefined,
  groupId: string | undefined,
  index: number,
  count: number
): DropLine {
  if (!place || place.groupId !== groupId) return undefined
  if (place.index === index) return "above"
  return index === count - 1 && place.index === count ? "below" : undefined
}

const DROP_LINE = {
  above:
    "before:absolute before:inset-x-0 before:-top-0.5 before:z-10 before:h-0.5 before:bg-primary",
  below:
    "after:absolute after:inset-x-0 after:-bottom-0.5 after:z-10 after:h-0.5 after:bg-primary",
}

const rowClass = (line: DropLine, dragged: boolean) =>
  cn("relative", dragged && "opacity-40", line && DROP_LINE[line])

type Action = { label: string; disabled?: boolean; run: () => void }

function ActionMenu(props: {
  item: SortableMember
  moves: Action[]
  others: Action[]
}) {
  // An action that opens the name field moves the focus there, so the menu must not take it back
  const keepFocus = useRef(false)
  const row = (action: Action) => (
    <DropdownMenuItem
      key={action.label}
      disabled={action.disabled}
      onSelect={() => {
        keepFocus.current = true
        action.run()
      }}
      className="any-pointer-coarse:py-3"
    >
      <span className="truncate">{action.label}</span>
    </DropdownMenuItem>
  )
  return (
    <DropdownMenu
      modal={false}
      onOpenChange={(open) => {
        if (open) keepFocus.current = false
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={CONTROL}
          aria-label={`Actions for ${props.item.name}`}
          data-actions-for={props.item.id}
        >
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-60"
        onCloseAutoFocus={(event) => {
          if (keepFocus.current) event.preventDefault()
        }}
      >
        {props.moves.map(row)}
        {props.others.length > 0 && <DropdownMenuSeparator />}
        {props.others.map(row)}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function DragHandle({
  name,
  handleRef,
}: {
  name: string
  handleRef: (element: Element | null) => void
}) {
  return (
    <Button
      ref={handleRef}
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(CONTROL, "cursor-grab touch-none")}
      aria-label={`Drag ${name}`}
    >
      <GripVertical />
    </Button>
  )
}

function Mark(props: { text?: string }) {
  if (!props.text) return null
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs text-warning-text">
      <TriangleAlert aria-hidden className="size-3.5" />
      {props.text}
    </span>
  )
}

function Name(props: { item: SortableMember; htmlFor?: string; off: boolean }) {
  const { item } = props
  const className = cn(
    "min-w-0 truncate py-1 text-sm",
    props.off && "text-muted-foreground"
  )
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
      {props.htmlFor ? (
        <label htmlFor={props.htmlFor} title={item.name} className={className}>
          {item.name}
        </label>
      ) : (
        <span title={item.name} className={className}>
          {item.name}
        </span>
      )}
      <Mark text={item.mark} />
    </span>
  )
}

function Rank(props: { rank?: number }) {
  return (
    <span className="w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
      {props.rank ?? <span aria-label="Off">-</span>}
    </span>
  )
}

/** Renames a group in place. An invalid name stays open with its error; Escape cancels. */
function NameField(props: {
  name: string
  error: (name: string) => string | undefined
  onSave: (name: string) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(props.name)
  const [error, setError] = useState<string>()
  const errorId = useId()
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  function save() {
    const trimmed = name.trim()
    const problem = props.error(trimmed)
    setError(problem)
    if (!problem) props.onSave(trimmed)
  }

  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <Input
        ref={input}
        value={name}
        aria-label="Group name"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          setName(event.target.value)
          if (error) setError(props.error(event.target.value.trim()))
        }}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return
          // The list may sit in a form or a side panel that also acts on these keys
          event.preventDefault()
          event.stopPropagation()
          if (event.key === "Enter") save()
          else props.onCancel()
        }}
      />
      {error && (
        <span id={errorId} className="text-sm text-destructive">
          {error}
        </span>
      )}
    </span>
  )
}

function MemberRow(props: {
  member: SortableMember
  groupId: string
  index: number
  off: boolean
  line: DropLine
  menu: ReactNode
}) {
  const { member } = props
  const { ref, handleRef, isDragSource } = useSortable({
    id: member.id,
    index: props.index,
    group: props.groupId,
    type: "item",
    accept: ACCEPT_ITEMS,
    data: { name: member.name },
  })
  return (
    <li
      ref={ref}
      className={cn(
        rowClass(props.line, isDragSource),
        "flex items-center gap-1"
      )}
    >
      <DragHandle handleRef={handleRef} name={member.name} />
      <Name item={member} off={props.off} />
      {props.menu}
    </li>
  )
}

function EntryRow(props: {
  entry: SortableEntry
  index: number
  rank?: number
  line: DropLine
  menu: ReactNode
  nameField?: ReactNode
  onEnabledChange: (enabled: boolean) => void
  children?: ReactNode
}) {
  const { entry } = props
  const isGroup = entry.members !== undefined
  const checkboxId = useId()
  const { ref, handleRef, isDragSource } = useSortable({
    id: entry.id,
    index: props.index,
    group: TOP_LEVEL,
    type: isGroup ? "group" : "item",
    accept: isGroup ? ACCEPT_GROUPS : ACCEPT_ALL,
    data: { name: entry.name },
  })
  const { ref: headerRef } = useDroppable({
    id: headerId(entry.id),
    accept: ACCEPT_ITEMS,
    disabled: !isGroup,
    data: { name: entry.name },
  })
  return (
    <li ref={ref} className={cn(rowClass(props.line, isDragSource), "py-1")}>
      <div ref={headerRef} className="flex items-center gap-1">
        <DragHandle handleRef={handleRef} name={entry.name} />
        <Rank rank={props.rank} />
        <Checkbox
          id={checkboxId}
          className="mx-2"
          checked={entry.enabled}
          onCheckedChange={(checked) => props.onEnabledChange(checked === true)}
          aria-label={props.nameField ? entry.name : undefined}
        />
        {props.nameField ?? (
          <Name item={entry} htmlFor={checkboxId} off={!entry.enabled} />
        )}
        {props.menu}
      </div>
      {props.children}
      {isGroup && <GroupEnd group={entry} />}
    </li>
  )
}

const MEMBERS = "border-l-2"

function ReadOnlyList(props: { label: string; items: SortableEntry[] }) {
  const ranks = rankItems(props.items)
  return (
    <ul aria-label={props.label} className="flex flex-col divide-y">
      {props.items.map((entry) => (
        <li key={entry.id} className="py-1">
          <div className="flex items-center gap-3">
            <Rank rank={ranks.get(entry.id)} />
            <Name item={entry} off={!entry.enabled} />
          </div>
          {entry.members && (
            <ul
              aria-label={entry.name}
              className={cn(MEMBERS, "ml-10 flex flex-col pl-3")}
            >
              {entry.members.map((member) => (
                <li key={member.id} className="flex">
                  <Name item={member} off={!entry.enabled} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The place of each item that is on, counted from 1. */
function rankItems(items: SortableEntry[]) {
  const on = items.filter((entry) => entry.enabled)
  return new Map(on.map((entry, index) => [entry.id, index + 1]))
}

/**
 * The bottom edge of a group's row, where the keyboard stops between the group's last item and the
 * row below. Going down, an item lands right after the group; going up, last in it.
 */
function GroupEnd({ group }: { group: SortableEntry }) {
  const { ref } = useDroppable({
    id: endId(group.id),
    accept: ACCEPT_ITEMS,
    data: { name: `end of ${group.name}` },
  })
  return <div ref={ref} className="absolute inset-x-0 bottom-0 h-1" />
}

function ListEnd() {
  const { ref } = useDroppable({
    id: LIST_END,
    accept: ACCEPT_ALL,
    data: { name: "end of list" },
  })
  return <div ref={ref} className="h-4" />
}

/**
 * An ordered list whose items the user turns on or off, reorders, and joins into groups that share
 * one place, such as the qualities of a quality profile. Drag a row by its handle with a mouse, a
 * finger, or the keyboard; the menu at the end of each row does the same without dragging. Groups
 * go one level deep and hold at least two items; a group left with one becomes that item. Every
 * change calls `onChange` with the whole new list, so the parent owns it. Without `onChange`, the
 * list is read-only text.
 */
export function SortableGroupList(props: {
  label: string
  items: SortableEntry[]
  onChange?: (items: SortableEntry[]) => void
}) {
  if (!props.onChange) {
    return <ReadOnlyList label={props.label} items={props.items} />
  }
  return (
    <EditableList
      label={props.label}
      items={props.items}
      onChange={props.onChange}
    />
  )
}

function EditableList(props: {
  label: string
  items: SortableEntry[]
  onChange: (items: SortableEntry[]) => void
}) {
  const { items, onChange } = props
  const [place, setPlace] = useState<Place>()
  const [renaming, setRenaming] = useState<string>()
  const [announcement, setAnnouncement] = useState("")
  const root = useRef<HTMLDivElement>(null)
  // A row that changes lists is a new element, so its menu button gets the focus back by ID
  const focusNext = useRef<string>(undefined)

  useEffect(() => {
    const id = focusNext.current
    if (!id) return
    focusNext.current = undefined
    root.current
      ?.querySelector<HTMLElement>(`[data-actions-for="${CSS.escape(id)}"]`)
      ?.focus()
  }, [items, renaming])

  const ranks = rankItems(items)

  function change(next: SortableEntry[], focusId: string, message: string) {
    focusNext.current = focusId
    setAnnouncement(message)
    onChange(next)
  }

  function moveAction(
    label: string,
    item: SortableMember,
    to: Place,
    disabled = false
  ): Action {
    return {
      label,
      disabled,
      run: () => {
        const next = moveTo(items, item.id, to)
        const at = locate(next, item.id)
        change(next, item.id, `${item.name}: place ${(at?.index ?? 0) + 1}`)
      },
    }
  }

  function moveActions(
    item: SortableMember,
    index: number,
    count: number,
    groupId?: string
  ) {
    return [
      moveAction("Move up", item, { groupId, index: index - 1 }, index === 0),
      moveAction(
        "Move down",
        item,
        { groupId, index: index + 2 },
        index === count - 1
      ),
    ]
  }

  function joinAction(entry: SortableEntry, index: number, other: number) {
    const neighbor = items.at(other)
    if (other < 0 || !neighbor) return []
    if (neighbor.members) {
      const end = other < index ? neighbor.members.length : 0
      return [
        moveAction(`Add to ${neighbor.name}`, entry, {
          groupId: neighbor.id,
          index: end,
        }),
      ]
    }
    return [
      {
        label: `Group with ${neighbor.name}`,
        run: () => {
          const created = createGroup(items, Math.min(index, other))
          setAnnouncement("Group created")
          setRenaming(created.groupId)
          onChange(created.items)
        },
      },
    ]
  }

  function entryActions(entry: SortableEntry, index: number): Action[] {
    const { members } = entry
    if (!members) {
      return [
        ...joinAction(entry, index, index - 1),
        ...joinAction(entry, index, index + 1),
      ]
    }
    return [
      { label: "Rename", run: () => setRenaming(entry.id) },
      {
        label: "Split group",
        run: () =>
          change(splitGroup(items, entry.id), members[0].id, "Group split"),
      },
    ]
  }

  function finishRename(entry: SortableEntry, name?: string) {
    setRenaming(undefined)
    focusNext.current = entry.id
    if (name && name !== entry.name) onChange(rename(items, entry.id, name))
  }

  return (
    <div ref={root}>
      <DragDropProvider
        plugins={(defaults) => [
          ...defaults,
          Accessibility.configure(ACCESSIBILITY_OPTIONS),
        ]}
        onDragStart={() => setRenaming(undefined)}
        onDragMove={({ operation, to }) =>
          // The operation still holds the position before this move
          setPlace(dropPlace(items, operation, to?.y))
        }
        onDragOver={(event) => {
          // Rows stay still during a drag; a line shows where the item lands
          event.preventDefault()
          setPlace(dropPlace(items, event.operation))
        }}
        onDragEnd={(event) => {
          const { operation, canceled } = event
          const to = dropPlace(items, operation)
          setPlace(undefined)
          if (canceled || !to || !operation.source) return
          onChange(moveTo(items, String(operation.source.id), to))
        }}
      >
        <ul aria-label={props.label} className="flex flex-col divide-y">
          {items.map((entry, index) => (
            <EntryRow
              // A group registers other drop targets than an item, so it is another row
              key={`${entry.members ? "group" : "item"}:${entry.id}`}
              entry={entry}
              index={index}
              rank={ranks.get(entry.id)}
              line={dropLine(place, undefined, index, items.length)}
              onEnabledChange={(enabled) =>
                onChange(setEnabled(items, entry.id, enabled))
              }
              nameField={
                renaming === entry.id ? (
                  <NameField
                    name={entry.name}
                    error={(name) => nameError(items, entry.id, name)}
                    onSave={(name) => finishRename(entry, name)}
                    onCancel={() => finishRename(entry)}
                  />
                ) : undefined
              }
              menu={
                <ActionMenu
                  item={entry}
                  moves={moveActions(entry, index, items.length)}
                  others={entryActions(entry, index)}
                />
              }
            >
              {entry.members && (
                <ul
                  aria-label={entry.name}
                  className={cn(MEMBERS, "ml-12 flex flex-col pl-2")}
                >
                  {entry.members.map((member, memberIndex, members) => (
                    <MemberRow
                      key={member.id}
                      member={member}
                      groupId={entry.id}
                      index={memberIndex}
                      off={!entry.enabled}
                      line={dropLine(
                        place,
                        entry.id,
                        memberIndex,
                        members.length
                      )}
                      menu={
                        <ActionMenu
                          item={member}
                          moves={moveActions(
                            member,
                            memberIndex,
                            members.length,
                            entry.id
                          )}
                          others={[
                            moveAction("Move out of group", member, {
                              index: index + 1,
                            }),
                          ]}
                        />
                      }
                    />
                  ))}
                </ul>
              )}
            </EntryRow>
          ))}
        </ul>
        <ListEnd />
        {/* Only the name follows the pointer, so the rows and the drop line stay readable */}
        <DragOverlay dropAnimation={null}>
          {(source) => (
            <span className="ml-10 block w-fit rounded-lg border bg-popover px-3 py-1 text-sm shadow-lg">
              {nameOf(source)}
            </span>
          )}
        </DragOverlay>
      </DragDropProvider>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  )
}
