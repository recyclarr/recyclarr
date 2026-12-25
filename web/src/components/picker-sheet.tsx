import { useState, type ReactNode } from "react"
import { LoaderCircle } from "lucide-react"

import { CheckList, type CheckItem } from "./check-list"
import { MessageAlert } from "./message-alert"
import { SearchInput } from "./search-input"
import { SearchMatch } from "./search-match"
import { SidePanel } from "./side-panel"
import { Button } from "./ui/button"
import { ButtonPair } from "./ui/button-pair"
import { Skeleton } from "./ui/skeleton"

/**
 * One guide item to pick. `added` items are already there and cannot be picked again. `inInstance`
 * puts it in the first list when the panel adds to a profile. `note` says something useful before
 * picking, such as that a group already brings the custom format.
 */
export type PickerItem = {
  id: string
  name: string
  category?: string
  added?: boolean
  inInstance?: boolean
  note?: string
}

export type PickerItems =
  | { state: "loading" }
  | {
      state: "failed"
      reason: string
      onRetry: () => void
      retrying?: boolean
    }
  | { state: "ready"; items: PickerItem[] }

const OTHER = "Other"

const categoryOf = (item: PickerItem) => item.category ?? OTHER

/** The items under their categories, in alphabetical order with the ones that have none last. */
function byCategory(items: PickerItem[]) {
  return [...new Set(items.map(categoryOf))]
    .sort((a, b) => {
      if (a === OTHER || b === OTHER) return a === OTHER ? 1 : -1
      return a.localeCompare(b)
    })
    .map((category) => ({
      category,
      items: items.filter((i) => categoryOf(i) === category),
    }))
}

/** An item to list; `matched` is its category when only that matched the search. */
type FoundItem = PickerItem & { matched?: string }

/** The gray text beside a name: the category that matched, then what the item says of itself. */
function ItemNote(props: { item: FoundItem; search: string }) {
  const { item, search } = props
  const own = item.added ? "Added" : item.note
  if (!item.matched) return own
  return (
    <>
      <SearchMatch text={item.matched} term={search} />
      {own && ` · ${own}`}
    </>
  )
}

const checkItem = (
  item: FoundItem,
  picked: ReadonlySet<string>,
  search: string
): CheckItem => ({
  id: item.id,
  name: item.name,
  checked: item.added === true || picked.has(item.id),
  locked: item.added,
  note: (item.matched || item.added || item.note) && (
    <ItemNote item={item} search={search} />
  ),
})

const includes = (text: string | undefined, term: string) =>
  text !== undefined && text.toLowerCase().includes(term.trim().toLowerCase())

type ResultsProps = {
  items: FoundItem[]
  instanceFirst?: boolean
  noun: string
  search: string
  picked: ReadonlySet<string>
  onPick: (id: string, picked: boolean) => void
}

/** One of the panel's two lists, whose own heading would only repeat `title`. */
function TitledList(props: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-heading text-base font-semibold">{props.title}</h3>
      {props.children}
    </div>
  )
}

/** The items under their categories, or as one list in the given order when none has any. */
function Items(props: ResultsProps & { title?: string }) {
  const { items, title } = props
  const list = (heading: string, some: PickerItem[]) => (
    <CheckList
      key={heading}
      heading={
        // The search matches the guide's categories, not the panel's own words
        heading === title || heading === OTHER ? (
          heading
        ) : (
          <SearchMatch text={heading} term={props.search} />
        )
      }
      headingHidden={heading === title}
      headingLevel={title ? 4 : 3}
      search={props.search}
      items={some.map((item) => checkItem(item, props.picked, props.search))}
      onChange={props.onPick}
    />
  )
  if (title && !items.some((i) => i.category)) return list(title, items)
  return byCategory(items).map((c) => list(c.category, c.items))
}

function Results(props: ResultsProps) {
  const { search } = props
  const found = props.items.filter(
    (i) => includes(i.name, search) || includes(i.category, search)
  )
  if (found.length === 0) {
    return (
      <p role="status" className="text-muted-foreground">
        No {props.noun} match &quot;{props.search.trim()}&quot;
      </p>
    )
  }
  if (!props.instanceFirst) return <Items {...props} items={found} />
  // One flat list, since the instance has few of them, with the ones left to pick first. A category
  // shows only where it alone matched.
  const here = found
    .filter((i) => i.inInstance)
    .sort((a, b) => Number(a.added ?? false) - Number(b.added ?? false))
    .map((i) => ({
      ...i,
      category: undefined,
      matched: includes(i.name, search) ? undefined : i.category,
    }))
  const lists = [
    { title: "Already in this instance", items: here },
    { title: "More from the guide", items: found.filter((i) => !i.inInstance) },
  ]
  return lists
    .filter((l) => l.items.length > 0)
    .map(({ title, items }) => (
      <TitledList key={title} title={title}>
        <Items {...props} items={items} title={title} />
      </TitledList>
    ))
}

function LoadingItems() {
  return (
    <div className="flex flex-col gap-3" aria-busy>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-5 w-48" aria-hidden />
      ))}
    </div>
  )
}

type PickerProps = {
  /** What it adds, in the plural: "custom formats". */
  noun: string
  items: PickerItems
  /** Lists what the instance has before the rest, when adding to one of its profiles. */
  instanceFirst?: boolean
  /** Another way to add one, such as a profile that is not from the guide. */
  other?: ReactNode
  /** Gets the IDs. Throws an `Error` with a plain sentence when adding fails. */
  onAdd: (picked: string[]) => void | Promise<void>
}

/** Mounts with each opening of the panel, so every opening starts with nothing picked. */
function usePicker(
  props: PickerProps & { onOpenChange: (open: boolean) => void }
) {
  const [search, setSearch] = useState("")
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState<string>()

  function pick(id: string, on: boolean) {
    const next = new Set(picked)
    if (on) next.add(id)
    else next.delete(id)
    setPicked(next)
  }

  async function add() {
    setAdding(true)
    setFailure(undefined)
    try {
      await props.onAdd([...picked])
      props.onOpenChange(false)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setAdding(false)
    }
  }

  return { search, setSearch, picked, pick, adding, failure, add }
}

function OpenPicker(
  props: PickerProps & { open: boolean; onOpenChange: (open: boolean) => void }
) {
  const { items, noun } = props
  const picker = usePicker(props)
  const count = picker.picked.size
  return (
    <SidePanel
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={`Add ${noun}`}
      footer={
        <>
          {picker.failure && (
            <MessageAlert title="Not added" messages={[picker.failure]} />
          )}
          <div className="flex items-center gap-2">
            <span role="status" className="flex-1 text-sm">
              {count > 0 && `${count} selected`}
            </span>
            <ButtonPair>
              <Button
                type="button"
                variant="outline"
                onClick={() => props.onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={count === 0 || picker.adding}
                onClick={() => void picker.add()}
              >
                {picker.adding && <LoaderCircle className="animate-spin" />}
                {picker.adding ? "Adding" : count > 0 ? `Add ${count}` : "Add"}
              </Button>
            </ButtonPair>
          </div>
        </>
      }
    >
      {props.other}
      {items.state === "loading" && <LoadingItems />}
      {items.state === "failed" && (
        <MessageAlert
          title={`Cannot load ${noun}`}
          messages={[items.reason]}
          onRetry={items.onRetry}
          retrying={items.retrying}
        />
      )}
      {items.state === "ready" && (
        <>
          {/* p-1 -m-1 leaves room for the focus outline, which the scrolling body would cut */}
          <div className="sticky top-0 z-10 -m-1 bg-popover p-1">
            <SearchInput
              label={`Search ${noun}`}
              placeholder={`Search ${items.items.length} ${noun}`}
              value={picker.search}
              onChange={picker.setSearch}
            />
          </div>
          <Results
            items={items.items}
            instanceFirst={props.instanceFirst}
            noun={noun}
            search={picker.search}
            picked={picker.picked}
            onPick={picker.pick}
          />
        </>
      )}
    </SidePanel>
  )
}

/**
 * The side panel that adds items from the guide to an instance or to one of its profiles: custom
 * formats, groups, or quality profiles. The user searches and picks several. `added` marks an item
 * that is already there and can be there only once: it stays in the list, checked and locked, and
 * reads "Added". With `instanceFirst`, for a profile, what the instance already has comes before
 * the rest of the guide, so reusing an item takes no search; `added` items come last there, and
 * keep their place under a guide category. The panel closes once `onAdd` finishes and stays open
 * with the reason when it fails.
 */
export function PickerSheet(
  props: PickerProps & { open: boolean; onOpenChange: (open: boolean) => void }
) {
  // Counts openings: each one gets a fresh picker, while a closing panel keeps its content
  const [opening, setOpening] = useState({ count: 0, open: props.open })
  if (opening.open !== props.open) {
    setOpening({
      count: opening.count + (props.open ? 1 : 0),
      open: props.open,
    })
  }
  return <OpenPicker key={opening.count} {...props} />
}
