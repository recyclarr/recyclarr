import { useState } from "react"
import { expect, screen, userEvent, waitFor } from "storybook/test"

import { shown } from "@/lib/story-queries"

import preview from "../../.storybook/preview"
import { SidePanel } from "./side-panel"
import { Button } from "./ui/button"

const meta = preview.meta({
  component: SidePanel,
  parameters: {
    docs: { story: { inline: false, height: "480px" } },
  },
  args: {
    open: false,
    onOpenChange: () => {},
    title: "Unwanted Formats",
    children: <p>What the panel edits.</p>,
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open)
    return (
      <>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Open
        </Button>
        <SidePanel
          {...args}
          open={open}
          onOpenChange={setOpen}
          footer={
            <Button className="ml-auto" onClick={() => setOpen(false)}>
              Done
            </Button>
          }
        />
      </>
    )
  },
})

export const Default = meta.story({
  args: { open: true },
  play: async () => {
    await shown(screen.findByRole("dialog", { name: "Unwanted Formats" }))
  },
})

/** Closing the panel returns the focus to the button that opened it. */
export const FocusReturned = meta.story({
  tags: ["behavior"],
  play: async ({ canvas }) => {
    const opener = canvas.getByRole("button", { name: "Open" })
    await userEvent.click(opener)
    await shown(screen.findByRole("dialog", { name: "Unwanted Formats" }))
    await userEvent.click(screen.getByRole("button", { name: "Done" }))
    await waitFor(() => expect(opener).toHaveFocus())
  },
})
