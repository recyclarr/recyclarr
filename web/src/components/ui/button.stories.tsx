import type { ReactNode } from "react"
import { LoaderCircle, RefreshCw } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Button } from "./button"

const meta = preview.meta({
  component: Button,
  args: { children: "Sync now" },
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "outline",
        "secondary",
        "ghost",
        "destructive",
        "destructive-outline",
        "link",
      ],
    },
    size: { control: "select", options: ["default", "sm", "xs"] },
  },
})

export const Default = meta.story()

export const Small = meta.story({ args: { size: "sm" } })

export const ExtraSmall = meta.story({ args: { size: "xs" } })

export const Outline = meta.story({ args: { variant: "outline" } })

export const Secondary = meta.story({ args: { variant: "secondary" } })

export const Ghost = meta.story({ args: { variant: "ghost" } })

/** The main action, as in the dialog that confirms it. */
export const Destructive = meta.story({
  args: { variant: "destructive", children: "Delete instance" },
})

/** Beside other actions, as in a page header. */
export const DestructiveOutline = meta.story({
  args: { variant: "destructive-outline", children: "Delete" },
})

function Example(props: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm text-muted-foreground">{props.title}</h2>
      <div className="flex flex-wrap gap-2">{props.children}</div>
    </section>
  )
}

/** The buttons that sit side by side: the main action comes last, a destructive one first. */
export const Combinations = meta.story({
  render: () => (
    <div className="flex flex-col gap-6">
      <Example title="Page header: main action">
        <Button>Sync now</Button>
      </Example>
      <Example title="Page header: other and main action">
        <Button variant="outline">Sync all</Button>
        <Button>Add instance</Button>
      </Example>
      <Example title="Page header: destructive and main action">
        <Button variant="destructive-outline">Delete</Button>
        <Button>Sync now</Button>
      </Example>
      <Example title="Page header: destructive, other, and main action">
        <Button variant="destructive-outline">Delete</Button>
        <Button variant="outline">Preview</Button>
        <Button>Sync now</Button>
      </Example>
      <Example title="Page header: destructive action alone">
        <Button variant="destructive-outline">Delete</Button>
      </Example>
      <Example title="Dialog: the main action is destructive">
        <Button variant="outline">Cancel</Button>
        <Button variant="destructive">Delete instance</Button>
      </Example>
      <Example title="Disabled">
        <Button variant="destructive-outline" disabled>
          Delete
        </Button>
        <Button variant="outline" disabled>
          Preview
        </Button>
        <Button disabled>Sync now</Button>
        <Button variant="destructive" disabled>
          Delete instance
        </Button>
      </Example>
    </div>
  ),
})

export const Link = meta.story({ args: { variant: "link" } })

export const Disabled = meta.story({ args: { disabled: true } })

export const WithIcon = meta.story({
  args: {
    children: (
      <>
        <RefreshCw /> Sync now
      </>
    ),
  },
})

export const Running = meta.story({
  args: {
    disabled: true,
    children: (
      <>
        <LoaderCircle className="animate-spin" /> Syncing
      </>
    ),
  },
})
