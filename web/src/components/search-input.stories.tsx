import { useState } from "react"
import { expect, screen } from "storybook/test"

import preview from "../../.storybook/preview"
import { SearchInput } from "./search-input"

const meta = preview.meta({
  component: SearchInput,
  args: {
    label: "Search custom formats",
    placeholder: "Search by name, group, or profile",
    value: "",
    onChange: () => {},
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <SearchInput {...args} value={value} onChange={setValue} />
  },
})

export const Default = meta.story({
  play: async () => {
    await expect(
      screen.getByRole("searchbox", { name: "Search custom formats" })
    ).toHaveValue("")
  },
})
