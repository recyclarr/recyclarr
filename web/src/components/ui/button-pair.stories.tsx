import { LoaderCircle } from "lucide-react"

import preview from "../../../.storybook/preview"
import { Button } from "./button"
import { ButtonPair } from "./button-pair"

const meta = preview.meta({ component: ButtonPair })

export const Default = meta.story({
  args: {
    children: (
      <>
        <Button variant="outline">Cancel</Button>
        <Button>Save</Button>
      </>
    ),
  },
})

export const Running = meta.story({
  args: {
    children: (
      <>
        <Button variant="outline" disabled>
          Cancel
        </Button>
        <Button disabled>
          <LoaderCircle className="animate-spin" /> Saving
        </Button>
      </>
    ),
  },
})
