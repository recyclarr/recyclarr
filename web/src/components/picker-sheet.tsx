import { useId, useState, type ReactNode } from "react"
import { ChevronDown, LoaderCircle, Search } from "lucide-react"

import { toggled } from "@/lib/guide-config"

import { CheckList, type CheckItem } from "./check-list"
import { MessageAlert } from "./message-alert"
import { SidePanel } from "./side-panel"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover"
import { Skeleton } from "./ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group"

/**
 * One guide item to pick. `added` items are already there and cannot be picked again. `note` says
 * something useful before picking, such as that a group already brings the custom format.
 */
export type PickerItem = {
  id: string
  name: string
  category?: string
  added?: boolean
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

/**
 * The profiles that will use the picked items. `suggested` gives the profiles the guide suggests
 * for one item: each item goes to its own suggestions, unless the user switches to choosing.
 */
export type UseIn = {
  profiles: { id: string; name: string }[]
  suggested?: (itemId: string) => string[]
}

/** What the user adds: each item with the profiles that will use it. */
export type Picked = { id: string; profiles: string[] }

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

const checkItem = (
  item: PickerItem,
  picked: ReadonlySet<string>
): CheckItem => ({
  id: item.id,
  name: item.name,
  checked: item.added === true || picked.has(item.id),
  locked: item.added,
  note: item.added ? "Added" : item.note,
})

/**
 * Which profiles the picked items go to: each item's own suggestions, or the `chosen` ones. The
 * chosen ones stay while suggestions apply, so switching back brings them back.
 */
type UseInChoice = { by: "suggestion" | "choice"; chosen: string[] }

const isChoice = (value: string): value is UseInChoice["by"] =>
  value === "suggestion" || value === "choice"

function chosenText(chosen: string[], useIn: UseIn) {
  // Only items with suggestions, which are groups, need a profile
  if (chosen.length === 0) {
    return useIn.suggested ? "Pick profiles" : "No profiles"
  }
  if (chosen.length > 1) return `${chosen.length} profiles`
  return useIn.profiles.find((p) => p.id === chosen[0])?.name ?? "1 profile"
}

/** The profiles as checkboxes in a box that stays open, since the user often picks several. */
function ProfilesField(props: {
  labelId: string
  errorId?: string
  useIn: UseIn
  chosen: string[]
  onChange: (profiles: string[]) => void
}) {
  const { useIn, chosen, labelId, errorId } = props
  const id = useId()
  return (
    <Popover modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-w-0 flex-1 justify-between"
          aria-labelledby={`${labelId} ${id}`}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
        >
          <span id={id} className="truncate">
            {chosenText(chosen, useIn)}
          </span>
          <ChevronDown aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-labelledby={labelId}>
        <CheckList
          heading="Profiles"
          headingHidden
          items={useIn.profiles.map((profile) => ({
            ...profile,
            checked: chosen.includes(profile.id),
          }))}
          onChange={(profileId, on) =>
            props.onChange(toggled(useIn.profiles, chosen, profileId, on))
          }
        />
      </PopoverContent>
    </Popover>
  )
}

function UseInField(props: {
  useIn: UseIn
  choice: UseInChoice
  onChange: (choice: UseInChoice) => void
  error?: string
}) {
  const { useIn, choice, onChange, error } = props
  const id = useId()
  const errorId = error && `${id}-error`
  const field = choice.by === "choice" && (
    <ProfilesField
      labelId={id}
      errorId={errorId}
      useIn={useIn}
      chosen={choice.chosen}
      onChange={(chosen) => onChange({ ...choice, chosen })}
    />
  )
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Label id={id} asChild>
          <span>Use in</span>
        </Label>
        {useIn.suggested ? (
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            aria-labelledby={id}
            aria-describedby={errorId}
            value={choice.by}
            // Clicking the current choice reports an empty value; the choice stays as it is
            onValueChange={(by) => isChoice(by) && onChange({ ...choice, by })}
          >
            <ToggleGroupItem value="suggestion">
              Suggested profiles
            </ToggleGroupItem>
            <ToggleGroupItem value="choice">Choose profiles</ToggleGroupItem>
          </ToggleGroup>
        ) : (
          field
        )}
      </div>
      {useIn.suggested && field && <div className="flex">{field}</div>}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function Results(props: {
  items: PickerItem[]
  noun: string
  search: string
  picked: ReadonlySet<string>
  onPick: (id: string, picked: boolean) => void
}) {
  const term = props.search.trim().toLowerCase()
  const found = props.items.filter((i) =>
    `${i.category ?? ""} ${i.name}`.toLowerCase().includes(term)
  )
  if (found.length === 0) {
    return (
      <p role="status" className="text-muted-foreground">
        No {props.noun} match &quot;{props.search.trim()}&quot;
      </p>
    )
  }
  return byCategory(found).map(({ category, items }) => (
    <CheckList
      key={category}
      heading={category}
      items={items.map((item) => checkItem(item, props.picked))}
      onChange={props.onPick}
    />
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
  useIn?: UseIn
  /** Another way to add one, such as a profile that is not from the guide. */
  other?: ReactNode
  /** Throws an `Error` with a plain sentence when adding fails. */
  onAdd: (picked: Picked[]) => void | Promise<void>
}

function initialChoice(useIn?: UseIn): UseInChoice {
  if (useIn?.suggested) return { by: "suggestion", chosen: [] }
  const profiles = useIn?.profiles ?? []
  return {
    by: "choice",
    chosen: profiles.length === 1 ? [profiles[0].id] : [],
  }
}

/** What keeps the picked items from being added: groups that would go to no profile. */
function missingProfiles(
  result: Picked[],
  choice: UseInChoice,
  props: PickerProps
) {
  const unused = result.filter((r) => r.profiles.length === 0)
  if (!props.useIn?.suggested || unused.length === 0) return undefined
  if (choice.by === "choice") return "Pick at least one profile"
  const items = props.items.state === "ready" ? props.items.items : []
  const names = unused.map((u) => items.find((i) => i.id === u.id)?.name)
  return `Choose profiles. The guide suggests none of yours for ${names.join(", ")}.`
}

/** Mounts with each opening of the panel, so every opening starts with nothing picked. */
function usePicker(
  props: PickerProps & { onOpenChange: (open: boolean) => void }
) {
  const { useIn } = props
  const [search, setSearch] = useState("")
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [choice, setChoice] = useState(() => initialChoice(useIn))
  const [useInError, setUseInError] = useState<string>()
  const [adding, setAdding] = useState(false)
  const [failure, setFailure] = useState<string>()

  function pick(id: string, on: boolean) {
    const next = new Set(picked)
    if (on) next.add(id)
    else next.delete(id)
    setPicked(next)
    setUseInError(undefined)
  }

  async function add() {
    const result = [...picked].map((id) => ({
      id,
      profiles:
        choice.by === "choice" ? choice.chosen : (useIn?.suggested?.(id) ?? []),
    }))
    const problem = missingProfiles(result, choice, props)
    if (problem) {
      setUseInError(problem)
      return
    }
    setAdding(true)
    setFailure(undefined)
    try {
      await props.onAdd(result)
      props.onOpenChange(false)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setAdding(false)
    }
  }

  function choose(next: UseInChoice) {
    setChoice(next)
    setUseInError(undefined)
  }

  return {
    search,
    setSearch,
    picked,
    pick,
    choice,
    choose,
    useInError,
    adding,
    failure,
    add,
  }
}

function OpenPicker(
  props: PickerProps & { open: boolean; onOpenChange: (open: boolean) => void }
) {
  const { items, useIn, noun } = props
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
          {useIn && useIn.profiles.length > 0 && (
            <UseInField
              useIn={useIn}
              choice={picker.choice}
              onChange={picker.choose}
              error={picker.useInError}
            />
          )}
          <div className="flex items-center gap-2">
            <span role="status" className="flex-1 text-sm">
              {count > 0 && `${count} selected`}
            </span>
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
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label={`Search ${noun}`}
              placeholder={`Search ${items.items.length} ${noun}`}
              className="pl-8"
              value={picker.search}
              onChange={(e) => picker.setSearch(e.target.value)}
            />
          </div>
          <Results
            items={items.items}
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
 * The side panel that adds items from the guide to an instance: custom formats, groups, or
 * quality profiles. The user searches, picks several under their categories, and, with `useIn`,
 * chooses the profiles that will use them. Items the instance already has read "Added". The panel
 * closes once `onAdd` finishes and stays open with the reason when it fails.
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
